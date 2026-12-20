import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {localFiles} from '../local.mjs'
import {nativeKey,nativeReaders,selectedReaders} from '../sources.mjs'
import {aggregate,DAY,pack,unpack,UNKNOWN,statusItem} from '../usage.mjs'
import {decodeBase64,restoreHistory,requestOnly} from '../editor/bridge.js'
import {quoteRows,NO_PRICE} from '../editor/pricing.js'
import {mergeToday} from '../merge.mjs'

const t=Date.parse('2026-05-20T00:00:00+08:00')/1000
const grant=['devin','codex','agy','claude','pi','ccswitch']
const decode=d=>decodeBase64(pack(d).toString('base64'))
const only=[0,'Composer 2','','仅请求','本地会话']
const submission=(offset,dim=0,session=1)=>[t+offset,dim,0,0,0,0,0,0,session,UNKNOWN]
function fixture(days=365,mixed=false){
  const dims=[only.slice(),[0,'GPT-5.5','','仅请求','本地会话']]
  const sources=['Cursor'],native=['cursor']
  const rows=[submission(3700),submission(3630),submission(60,1,2)]
  if(mixed){
    dims.push([1,'GPT-5.5','','正常','本地会话'])
    sources.push('Codex');native.unshift('codex')
    rows.push([t+1,2,100,120,80,0,1000,3000,3,250000])
  }
  if(days>1)rows.push(submission(-1))
  const header={schema:2,begin:t-(days-1)*DAY,at:t+7200,n:rows.length,orca:0,warnings:[],
    sources,agents:sources.slice(),native,dims,sessionKeys:['',...['a','b','c'].map(x=>x.repeat(24))]}
  return {header,columns:Array.from({length:10},(_,k)=>Uint32Array.from(rows,r=>r[k]))}
}

test('Cursor needs a separate grant. Old masks never grow implicitly and every scope round trips',()=>{
  assert.deepEqual(selectedReaders(grant),grant)
  assert.equal(nativeKey(grant),'native-63')
  assert.deepEqual(nativeReaders('native-64'),['cursor'])
  assert.deepEqual(nativeReaders('native-127'),[...grant,'cursor'])
  for(let i=1;i<128;i++)assert.equal(nativeKey(nativeReaders('native-'+i)),'native-'+i)
})

test('Cache records cannot move between reader grants by renaming the file',async tctx=>{
  const dir=await mkdtemp(join(tmpdir(),'atlas-cursor-'))
  tctx.after(()=>rm(dir,{recursive:true,force:true}))
  const files=localFiles(dir),data=fixture()
  await files.save('native-64',pack(data))
  assert.deepEqual((await files.load('native-64')).data,unpack(pack(data)))
  await files.save('native-63',pack(data))
  await assert.rejects(files.load('native-63'),/scope/)
  data.header.native=grant
  await files.save('native-63',pack(data))
  await assert.rejects(files.load('native-63'),/scope/)
  const legacy=fixture()
  legacy.header.native=grant
  legacy.header.sources=legacy.header.agents=['Codex']
  legacy.header.dims.forEach(d=>{d[3]='正常'})
  await files.save('native-63',pack(legacy))
  assert.equal((await files.load('native-63')).data.header.n,4)
})

test('Request-only rows have no bill even when a matching model has a rate card or a free override',()=>{
  const d=fixture(365,true)
  const rates=new Map([['Composer 2',[1000,2000,300,500]],['GPT-5.5',[0,0,0,0]]])
  assert(requestOnly(d.header.dims[0]))
  assert(!requestOnly(d.header.dims[2]))
  for(const map of [new Map(),rates]){
    const q=quoteRows(d.header,d.columns,map)
    assert.deepEqual([...q.values],[NO_PRICE,NO_PRICE,NO_PRICE,25000000,NO_PRICE])
    assert(!q.origins.some(Boolean))
    const summary=aggregate(d,map,'today',t)
    const {total,models,sources,bots,onlyHours,onlyDays}=summary
    assert.equal(total.n,4)
    assert.equal(total.only,3)
    assert.equal(total.onlySessions,2)
    assert.equal(total.tokens,300)
    assert.equal(total.usd,.25)
    assert.equal(total.priced,1)
    assert.equal(total.cache,80)
    assert.equal(total.input,180)
    assert.equal(total.speed.n,1)
    assert.equal(total.speedText,'60.0')
    assert.deepEqual(onlyHours.slice(0,2),[1,2])
    assert.deepEqual(onlyDays,[3])
    assert.deepEqual(models.map(g=>[g.name,g.n,g.only,g.onlySessions]),[['GPT-5.5',2,1,1],['Composer 2',2,2,1]])
    assert.deepEqual(sources.map(g=>[g.name,g.n,g.only]),[['Codex',1,0],['Cursor',3,3]])
    assert.deepEqual(bots.map(g=>[g.id,g.only]),[['',3]])
    assert.deepEqual(JSON.parse(JSON.stringify(summary)),summary)
    assert.equal(statusItem(summary,'both').text,'300+ · $0.25+')
    assert.match(statusItem(summary,'tokens').tooltip,/3 条 Cursor 请求/)
  }
})

test('Cursor alone counts sessions and real times without reporting free or zero Token usage',()=>{
  const s=aggregate(unpack(pack(fixture())),new Map(),'365d',t)
  assert.equal(s.total.n,4)
  assert.equal(s.total.only,4)
  assert.equal(s.total.onlySessions,2)
  assert.equal(s.total.priced,0)
  assert.equal(s.total.speedText,'—')
  assert.deepEqual(s.onlyDays.slice(-2),[1,3])
  for(const mode of ['tokens','cost','both']){
    const bar=statusItem(s,mode)
    assert.equal(bar.text,'4 次请求')
    assert.match(bar.tooltip,/— Token/)
    assert.doesNotMatch(bar.tooltip,/0 Token|\$0/)
  }
})

test('Snapshot, editor and incremental merge refuse invented usage, timing or attribution',async()=>{
  for(const corrupt of [
    d=>{d[3]='正常'},d=>{d[2]='high'},d=>{d[4]='CC Switch'},d=>{d.push('x')},
    (d,h)=>{h.sources[0]='Codex'},(d,h)=>{h.agents[0]='Codex'},
    ...[2,3,4,5,6,7,9].map(k=>(d,h,c)=>{c[k][0]=1})
  ]){
    const bad=fixture()
    corrupt(bad.header.dims[0],bad.header,bad.columns)
    assert.throws(()=>unpack(pack(bad)))
    await assert.rejects(decode(bad))
    assert.throws(()=>mergeToday(bad,fixture(1)))
  }
})

test('Replacing today preserves prior request-only session links without leaking IDs or recharging',async()=>{
  const old=fixture(),fresh=fixture(1,true),remap={}
  const merged=mergeToday(old,fresh,remap)
  const patch={header:{...merged.header,n:fresh.header.n,remap},columns:merged.columns.map(c=>c.slice(0,fresh.header.n))}
  const restored=restoreHistory(await decode(old),await decode(patch))
  assert.deepEqual(restored,unpack(pack(merged)))
  const {total}=aggregate(restored,new Map(),'365d',t)
  assert.deepEqual([total.n,total.only,total.onlySessions,total.priced,total.tokens],[5,4,2,1,300])
  remap.dims[0]=2
  assert.throws(()=>restoreHistory(old,patch),/patch type/)
})
