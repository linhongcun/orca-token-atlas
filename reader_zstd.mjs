// A single worker-owned Node process for compressed Codex archives. stdin
// transports only data: [u64 compressed size][bytes] repeating. stdout sends
// [u32 length][chunk] and a zero-length terminator per file. No paths or CLI
// arguments cross the pipe. A bad frame stops this process, never the scan.
import {Readable} from 'node:stream'
import {once} from 'node:events'
import {constants,createZstdDecompress} from 'node:zlib'

const input=process.stdin[Symbol.asyncIterator]()
let tail=Buffer.alloc(0)
async function* take(size) {
  while(size>0){
    if(!tail.length){
      const next=await input.next()
      if(next.done)throw new Error('end')
      tail=next.value
    }
    const part=tail.subarray(0,size)
    tail=tail.subarray(part.length)
    size-=part.length
    yield part
  }
}
async function send(chunk) {
  if(!process.stdout.write(chunk))await once(process.stdout,'drain')
}
try {
  for(;;){
    let header=Buffer.alloc(0)
    for await(const part of take(8))header=Buffer.concat([header,part])
    const size=Number(header.readBigUInt64LE())
    if(!size)break
    if(!Number.isSafeInteger(size))throw new Error('size')
    const decoder=createZstdDecompress({chunkSize:256*1024,
      params:{[constants.ZSTD_d_windowLogMax]:27}})
    const source=Readable.from(take(size),{objectMode:false})
    source.on('error',error=>decoder.destroy(error))
    for await(const chunk of source.pipe(decoder)){
      const length=Buffer.alloc(4)
      length.writeUInt32LE(chunk.length)
      await send(length)
      await send(chunk)
    }
    await send(Buffer.alloc(4))
  }
} catch {
  process.exit(1)
}
