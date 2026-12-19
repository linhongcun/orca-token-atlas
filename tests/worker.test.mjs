import assert from 'node:assert/strict'
import test from 'node:test'
import {gunzipSync} from 'node:zlib'
import {service} from '../main.mjs'
import {nativeReaders} from '../sources.mjs'
import {pack, unpack} from '../usage.mjs'

const DAY=86400, BJ=Date.parse('2026-12-18T00:00:00+08:00')/1000, START=BJ+3600
const MISSING=0xffffffff
const defer=()=>{let resolve,reject; const promise=new Promise((r,j)=>{resolve=r;reject=j});return {promise,resolve,reject}}
const turn=()=>new Promise(r=>setImmediate(r))

function sample(at=START,days=30,scope='native-3',count=1) {
  const d=Math.floor((at+28800)/DAY)*DAY-28800
  const rows=[]
  const native=nativeReaders(scope)
  const managed=native.includes('devin')
  if(managed)rows.push([at,0,count*1_000_000,100_000,500_000,300_000,11,44,1,MISSING])
  if(native.includes('codex'))rows.push([at,1,220,10,100,0,25,60,2,1234567])
  if(days>=30)rows.push([d-1,managed?0:1,1111,2222,0,0,45,100,managed?1:2,0])
  if(days===365)rows.push([d-364*DAY,managed?0:1,7100,200,300,0,10,50,managed?1:2,500000])
  const header={schema:2,at,begin:d-(days-1)*DAY,n:rows.length,orca:1,native,
    sources:['Orca · abc','Codex'],agents:['Devin','Codex'],warnings:[],
    sessionKeys:['','1'.repeat(24),'2'.repeat(24)],
    dims:[[0,'SWE-2.1','max','正常','本地会话'],[1,'GPT','','正常','本地会话']]}
  return {header,columns:Array.from({length:10},(_,j)=>Uint32Array.from(rows,r=>r[j]))}
}
function harness(t, {grants=['devin','codex'],...config}={}, at=START) {
  const panel=new Map(), commands=new Map(), listeners=new Set()
  const host={opts:config,clock:at,loads:[],scans:[],saved:new Map(),posted:[],bars:[],calls:[],logs:[],storage:new Map()}
  if(grants)host.storage.set('native-readers-v2',grants)
  const add=map=>(id,fn)=>{assert(!map.has(id));map.set(id,fn);return {dispose:()=>map.delete(id)}}
  const orca={
    host:{async call(name,value){assert.equal(name,'statusBar.update');host.bars.push(structuredClone(value));return {ok:true}}},
    commands:{register:add(commands)},
    panels:{handle:add(panel),post:(name,msg)=>{assert.equal(name,'changed');host.posted.push(structuredClone(msg))}},
    settings:{async get(){return {...host.opts}},onDidChange(fn){listeners.add(fn);return {dispose:()=>listeners.delete(fn)}}},
    storage:{async get(key){return structuredClone(host.storage.get(key)??null)},async set(key,v){host.storage.set(key,structuredClone(v))}},
    log(msg){host.logs.push(msg)}
  }
  const files={
    async scan(scope,days,signal){
      host.scans.push({scope,days,signal,at:host.clock})
      return host.collect?host.collect(scope,days,signal):sample(host.clock,days,scope)
    },
    async load(scope){
      host.loads.push(scope)
      const bytes=host.saved.get(scope)
      return bytes?{bytes,data:unpack(bytes)}:null
    },
    async save(scope,bytes){host.saved.set(scope,Buffer.from(bytes))},
    async open(kind){host.calls.push(kind)}
  }
  const worker=service(orca,files,()=>host.clock)
  Object.assign(host,{worker,files,orca,
    launch:()=>worker.launch(),settle:()=>worker.settle(),
    async configure(patch){Object.assign(host.opts,patch);for(const fn of listeners)fn();await turn()},
    api:(name,input)=>panel.get(name)(input), cmd:name=>commands.get(name)(),
    summary:range=>panel.get('summary')({range}),state:()=>panel.get('state')(),
    async tick(at){host.clock=at;worker.tick();await worker.settle()},
    history:()=>host.scans.map(x=>[x.scope,x.days]),bar:()=>host.bars.at(-1),
    async stop(){await worker.stop();assert.equal(panel.size+commands.size+listeners.size,0)}
  })
  t.after(async()=>{if(panel.size)await host.stop()})
  return host
}
async function download(h) {
  const {version,parts}=await h.state()
  const chunks=[]
  for(let index=0;index<parts;index++) {
    const chunk=await h.api('part',{version,index})
    assert(chunk.length>0 && chunk.length<=512*1024)
    chunks.push(chunk)
  }
  for(const index of [-1,0.1,parts])assert.equal(await h.api('part',{version,index}),null)
  assert.equal(await h.api('part',{version:'old',index:0}),null)
  const bytes=Buffer.from(chunks.join(''),'base64')
  const raw=gunzipSync(bytes)
  const header=JSON.parse(raw.subarray(0,raw.indexOf(10)))
  assert(!('sessionKeys' in header))
  assert(!('sourceKey' in header))
  return bytes
}
test('Starts cached, coalesces refresh, opens both views and transmits sanitized chunks',async t=>{
  const h=harness(t), pending=defer()
  h.saved.set('native-3',pack(sample(START-60)))
  h.collect=()=>pending.promise
  await h.launch()
  const prev=await h.state()
  assert.equal(prev.at,START-60);assert(prev.busy)
  assert.equal((await h.api('refresh')).ok,false)
  assert.equal(h.scans.length,1)
  await h.cmd('atlas.overview');await h.cmd('atlas.dashboard');assert((await h.api('open')).ok)
  assert.deepEqual(h.calls,['usage','dashboard','dashboard'])
  pending.resolve(sample());await h.settle()
  const cur=await h.state()
  assert(!cur.busy);assert.notEqual(cur.version,prev.version);assert.equal(cur.at,START)
  assert.equal(await h.api('part',{version:prev.version,index:0}),null)
  assert.deepEqual(await download(h),h.saved.get('native-3'))
  assert.equal((await h.summary()).total.usd,1.234567)
  assert.equal((await h.summary()).total.tokens,1900330)
  assert.equal((await h.summary('yesterday')).total.tokens,3333)
  assert.equal((await h.summary('7d')).total.n,3)
  assert.equal((await h.summary('30d')).total.n,3)
  assert.match(h.bar().text,/\$1\.23\+/);assert.match(h.bar().tooltip,/1 次未计价/)
  assert(!h.posted.at(-1).busy);assert.equal(h.posted.at(-1).version,cur.version)
  await h.cmd('atlas.refresh');await h.settle()
  assert.deepEqual(h.history(),[['native-3',30],['native-3',30]])
})
test('Panel and status tooltip share output timing across groups regardless of pricing',async t=>{
  const h=harness(t)
  h.collect=(scope,days)=>{
    const data=sample(h.clock,days,scope)
    const [,,,output,,,first,duration]=data.columns
    output.set([300,200])
    first.set([1000,500,0])
    duration.set([3000,2500,0])
    return data
  }
  await h.launch();await h.settle()
  const {total,models,sources,bots}=await h.summary()
  assert.equal(total.priced,1)
  assert.equal(total.speed.n,2)
  assert.equal(total.speed.ms,4000)
  assert.deepEqual(bots[0].speed,total.speed)
  assert.deepEqual(models.map(g=>g.speed.n),[1,1])
  assert.deepEqual(sources.map(g=>g.speedText),models.map(g=>g.speedText))
  assert.equal(total.speedText,'125.0')
  assert(h.bar().tooltip.includes('输出速度 '+total.speedText))
  assert(h.bar().tooltip.includes(total.speedHint))
  assert(!h.bar().text.includes('Token/s'))
  assert.equal((await h.summary('yesterday')).total.speedText,'—')
})
test('A stable warning still allows a day refresh. Changes in coverage or permissions reload history',async t=>{
  const h=harness(t)
  let key='a'.repeat(24), warnings=['Unconfigured account']
  h.collect=(scope,days)=>{
    const data=sample(h.clock,days,scope)
    Object.assign(data.header,{sourceKey:key,warnings})
    return data
  }
  await h.launch();await h.settle()
  await h.tick(START+300);await h.tick(START+600)
  assert.deepEqual(h.history().map(x=>x[1]),[30,1,1])
  assert.deepEqual((await h.summary()).warnings,warnings)
  await download(h)
  key='b'.repeat(24)
  await h.tick(START+900)
  assert.deepEqual(h.history().slice(-2),[['native-3',1],['native-3',30]])
  warnings=[]
  await h.tick(START+1200)
  assert.deepEqual(h.history().slice(-2),[['native-3',1],['native-3',30]])
  assert.deepEqual((await h.summary()).warnings,[])
})
test('Automatic mode refreshes only today every five minutes, falls back on incomplete day, rolls at Beijing midnight',async t=>{
  const h=harness(t);await h.launch();await h.settle()
  await h.tick(START+299);assert.equal(h.scans.length,1)
  h.collect=(scope,days)=>sample(h.clock,days,scope,3)
  await h.tick(START+300)
  assert.deepEqual(h.history(),[['native-3',30],['native-3',1]])
  assert.equal((await h.summary()).total.tokens,3900330)
  assert.equal((await h.summary('yesterday')).total.n,1)
  h.collect=(scope,days)=>{
    const snap=sample(h.clock,days,scope)
    if(days===1)snap.header.warnings.push('缺少来源')
    return snap
  }
  await h.tick(START+600)
  assert.deepEqual(h.history().slice(-2),[['native-3',1],['native-3',30]])
  assert.deepEqual((await h.summary()).warnings,[])
  await h.tick(BJ+DAY-10);const n=h.scans.length
  await h.tick(BJ+DAY)
  assert.equal(h.scans.length,n+1);assert.equal(h.scans.at(-1).days,30)
  assert.equal((await h.summary()).at,BJ+DAY);assert.equal((await h.summary('yesterday')).total.n,1)
  await h.tick(BJ+5*DAY+10);assert.equal(h.scans.length,n+2)
})
test('Midnight during a running refresh rejects the previous day and recovers automatically',async t=>{
  const h=harness(t), pending=defer()
  await h.launch();await h.settle()
  h.collect=()=>pending.promise
  h.clock=BJ+DAY-15;h.worker.tick()
  assert.equal(h.scans.at(-1).days,1)
  h.clock=BJ+DAY;h.worker.tick()
  h.collect=null
  pending.reject(Error('crossed midnight'));await h.settle()
  await h.tick(BJ+DAY+10)
  if ((await h.summary()).uncovered) {
    t.diagnostic('Midnight in-flight scan waits for the configured interval even after the next 10s tick')
    assert.equal(unpack(h.saved.get('native-3')).header.at,START)
    await h.tick(BJ+DAY+300)
  }
  assert(!(await h.summary()).uncovered)
  assert.equal(h.scans.at(-1).days,30)
})
test('Manual mode, hidden/tokens/cost status, interval changes and uncovered stale midnight',async t=>{
  const h=harness(t,{interval:0,bar:'off'})
  h.saved.set('native-3',pack(sample()))
  await h.launch();await h.settle()
  assert(!h.bar().visible);assert.equal(h.scans.length,0)
  await h.configure({bar:'tokens'});assert.match(h.bar().text,/Token/);assert(h.bar().visible)
  await h.configure({bar:'cost'});assert.equal(h.bar().text,'$1.23+')
  await h.tick(BJ+DAY+1)
  assert((await h.summary()).uncovered);assert.equal(h.bar().text,'今日待更新');assert(!h.scans.length)
  await h.configure({interval:10});await h.settle()
  assert.deepEqual(h.history(),[['native-3',30]])
  await h.tick(BJ+DAY+600);assert.equal(h.scans.length,1)
  await h.tick(BJ+DAY+601);assert.equal(h.scans.length,2)
  await h.configure({interval:0});await h.tick(BJ+DAY+1601);assert.equal(h.scans.length,2)
})
test('Changing source cancels an in-flight scan and isolates its cache, even for out-of-order results',async t=>{
  const h=harness(t),pending=defer()
  h.collect=()=>pending.promise
  await h.launch();h.collect=null
  await h.api('access',{ids:['devin']});await h.settle()
  assert(h.scans[0].signal.aborted);assert.deepEqual(h.history(),[['native-3',30],['native-1',30]])
  assert.equal((await h.state()).source,'native-1');assert.equal((await h.summary()).total.n,1)
  assert.equal((await h.summary()).models[0].name,'SWE-2.1');assert.equal(h.bar().text.includes('未计价'),true)
  const after=await h.state()
  pending.resolve(sample());await turn()
  assert.deepEqual(await h.state(),after);assert(!h.saved.has('native-3'))
  await h.api('access',{ids:['codex']});await h.settle()
  assert.equal((await h.summary()).models[0].name,'GPT')
  assert.deepEqual([...h.saved.keys()],['native-1','native-2'])
})
test('Manual rates persist, only price missing rows and revert; invalid/write-failed requests leave totals intact',async t=>{
  const h=harness(t)
  h.storage.set('model-rates-v1',[['bad',[-1,2,3,4]],['SWE-2.1',[1e6,2e6,3e6,4e6]]])
  await h.launch();await h.settle()
  const before=await h.state()
  assert.equal(before.rates.length,1);assert.equal((await h.summary()).total.usd,5.134567)
  assert.equal((await h.summary()).total.manual,1)
  for(const value of [[-1,0,0,0],[1,2,3],[1,2,3,NaN],[0,0,0,1e13]])assert(!(await h.api('rate',{name:'GPT',value})).ok)
  await Promise.all(['GPT','SWE-2.1'].map(name=>h.api('rate',{name,value:[0,0,0,0]})))
  assert.equal((await h.state()).rates.length,2)
  assert.equal((await h.summary()).total.usd,1.234567);assert.equal((await h.summary()).total.priced,2)
  assert.equal((await h.state()).version,before.version);assert.notEqual((await h.state()).revision,before.revision)
  assert((await h.api('rate',{name:'SWE-2.1',value:null})).ok)
  assert.equal((await h.summary()).total.priced,1)
  assert.deepEqual(h.storage.get('model-rates-v1'),[['GPT',[0,0,0,0]]])
  h.orca.storage.set=async()=>{throw Error('disk')}
  assert(!(await h.api('rate',{name:'GPT',value:null})).ok)
  assert.equal((await h.state()).rates.length,1)
})
test('Appearance follows Orca by default and persists without changing the usage snapshot',async t=>{
  const h=harness(t)
  await h.launch();await h.settle()
  const before=await h.state(),summary=await h.summary(),posts=h.posted.length
  assert.equal(before.appearance,'auto')
  assert.equal(summary.appearance,'auto')
  assert.deepEqual(await h.api('appearance',{}),{ok:true,appearance:'auto'})
  assert(!h.storage.has('appearance-v1'))
  for(const mode of ['dark','light','auto']){
    assert.deepEqual(await h.api('appearance',{mode}),{ok:true,appearance:mode})
    assert.equal(h.storage.get('appearance-v1'),mode)
    assert.deepEqual(await h.state(),{...before,appearance:mode})
    assert.deepEqual(await h.summary(),{...summary,appearance:mode})
  }
  assert.deepEqual(h.posted.slice(posts).map(m=>m.appearance),['dark','light','auto'])
  assert(h.posted.slice(posts).every(m=>m.appearanceOnly))
  assert.deepEqual(h.history(),[['native-3',30]])
})
test('Appearance loads before the first view and safely defaults on unavailable or invalid preferences',async t=>{
  for(const saved of ['dark','light','auto','invalid',null]){
    const h=harness(t,{grants:null})
    if(saved===null)h.orca.storage.get=async key=>{if(key==='appearance-v1')throw Error('private path')}
    else h.storage.set('appearance-v1',saved)
    const expected=['dark','light'].includes(saved)?saved:'auto'
    await h.launch()
    assert.equal(h.posted[0].appearance,expected)
    assert.equal((await h.state()).appearance,expected)
    assert.equal((await h.summary()).appearance,expected)
    assert(!h.logs.join('').includes('private path'))
    assert.deepEqual(h.history(),[])
  }
})
test('Invalid and failed appearance writes are never announced; overlapping requests keep their order',async t=>{
  const h=harness(t,{grants:null}),pending=defer(),writes=[]
  await h.launch()
  const posts=h.posted.length
  h.orca.storage.set=async(key,value)=>{
    writes.push(value)
    if(writes.length===1)await pending.promise
    h.storage.set(key,value)
  }
  for(const mode of [null,undefined,'__proto__','Dark',1,{},['light']]){
    assert.deepEqual(await h.api('appearance',{mode}),{ok:false})
  }
  const rejected=h.api('appearance',{mode:'dark'})
  const next=h.api('appearance',{mode:'light'})
  const read=h.api('appearance',{})
  await turn()
  assert.deepEqual(writes,['dark'])
  assert.equal((await h.state()).appearance,'auto')
  assert.equal(h.posted.length,posts)
  pending.reject(Error('disk'))
  assert.deepEqual(await rejected,{ok:false})
  assert.deepEqual(await next,{ok:true,appearance:'light'})
  assert.deepEqual(await read,{ok:true,appearance:'light'})
  await h.api('appearance',{mode:'light'})
  assert.deepEqual(writes,['dark','light'])
  assert.equal(h.storage.get('appearance-v1'),'light')
  assert.deepEqual(h.posted.slice(posts).map(m=>m.appearance),['light'])
  assert.deepEqual(h.history(),[])
})
test('Scan failures and bad cache are reported safely, last snapshot survives, save failures retain fresh memory',async t=>{
  const h=harness(t)
  h.saved.set('native-3',Buffer.from('bad cache'))
  h.collect=()=>{throw Error('private log')}
  await h.launch();await h.settle()
  assert.equal((await h.state()).parts,0);assert(!h.bar().tooltip.includes('private log'))
  h.collect=null;await h.api('refresh');await h.settle()
  const ok=await h.state();assert(!ok.error)
  h.collect=()=>{throw Object.assign(Error('private log'),{publicMessage:'读取失败'})}
  await h.tick(START+300)
  assert.equal((await h.state()).version,ok.version);assert.equal((await h.summary()).error,'读取失败')
  assert.equal(h.bar().tone,'warning');assert.equal((await h.summary()).total.n,2)
  h.collect=null;h.files.save=async()=>{throw Error('disk')}
  await h.tick(START+600)
  assert.equal((await h.state()).at,START+600);assert.match((await h.state()).error,/缓存/)
  assert.equal(unpack(h.saved.get('native-3')).header.at,START)
  h.files.open=async()=>{throw Error('cannot open')}
  assert(!(await h.api('open')).ok)
})
test('Stopping aborts active collection, disposes handlers and prevents further work',async t=>{
  const h=harness(t)
  h.collect=(_,__,signal)=>new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(Error('stop'))))
  await h.launch()
  const posts=h.posted.length;await h.stop();assert(h.scans[0].signal.aborted)
  await h.tick(START+3600);assert.equal(h.scans.length,1);assert.equal(h.posted.length,posts)
})
test('Toolbar defaults to today, repeated full checks still available with Shift, command or fresh start',async t=>{
 const h=harness(t)
 await h.launch();await h.settle()
 h.clock+=10
 await h.api('refresh');await h.settle()
 await h.api('refresh',{full:true});await h.settle()
 await h.cmd('atlas.refresh');await h.settle()
 assert.deepEqual(h.history().map(e=>e[1]),[30,1,30,30])
 const h2=harness(t,{interval:0})
 h2.saved.set('native-3',pack(sample()))
 await h2.launch();await h2.api('refresh');await h2.settle()
 assert.deepEqual(h2.history(),[['native-3',30]])
})
test('Patch is version-bound and contains no session keys. Reassembled records match the full snapshot',async t=>{
 const {decodeBase64,restoreHistory}=await import('../editor/bridge.js')
 const h=harness(t),original=sample(),n=5000
 original.columns=original.columns.map((col,k)=>Uint32Array.from({length:n},(_,i)=>i<2?col[i]:
  k===0?BJ-i:k===1||k===8?col[2]:i*k))
 original.header.n=n
 h.collect=()=>original
 await h.launch();await h.settle()
 const prev=await h.state(),data=unpack(await download(h))
 h.collect=(scope,days)=>sample(h.clock,days,scope,2)
 h.clock+=20
 await h.api('refresh');await h.settle()
 const s=await h.state()
 assert.equal(s.patch.base,prev.version)
 assert.equal(await h.api('part',{base:'stale',version:s.version,index:0}),null)
 const parts=await Promise.all(Array.from({length:s.patch.parts},(_,index)=>h.api('part',{base:prev.version,version:s.version,index})))
 const prefix=await decodeBase64(parts.join(''))
 assert(!('sessionKeys' in prefix.header))
 assert(!JSON.stringify(prefix.header).includes('1'.repeat(24)))
 assert.deepEqual(restoreHistory(data,prefix),unpack(await download(h)))
 await h.api('refresh',{full:true});await h.settle()
 assert.equal((await h.state()).patch,null)
})
test('Worker results contain only JSON values, including when the collector is idle',async t=>{
 const h=harness(t)
 const assertJSON=v=>assert.deepEqual(v,JSON.parse(JSON.stringify(v)))
 await h.launch();await h.settle()
 for(const mode of [false,true]){
  assertJSON(await h.state());assertJSON(await h.summary())
  const pending=defer();h.collect=()=>pending.promise
  await h.api('refresh',{full:mode})
  assertJSON(await h.state());assertJSON(await h.summary())
  pending.resolve(sample(START,mode?30:1));await h.settle()
 }
 assertJSON(await h.state());assertJSON(await h.summary())
})
test('Year is opt-in, cached, and survives today, full refresh, restart, and rollover',async t=>{
  const h=harness(t)
  await h.launch();await h.settle()
  const pending=await h.summary('365d')
  assert(!pending.historyReady && pending.uncovered)
  assert.equal(pending.total.n,0)
  await h.api('history');await h.settle()
  const year=await h.summary('365d')
  assert(year.historyReady && !year.historyPending)
  assert.equal(year.days.length,365)
  assert.equal(year.days[0],7600)
  assert.equal(year.earliest,BJ-364*DAY)
  assert.equal(year.total.tokens,year.days.reduce((a,b)=>a+b))
  assert.equal(year.total.n,4)
  assert.equal((await h.summary('30d')).total.n,3)
  assert.equal((await h.summary('today')).total.n,2)
  await h.api('history');await h.settle()
  await h.tick(START+300)
  assert.deepEqual(h.history().map(x=>x[1]),[30,365,1])
  assert.equal((await h.summary('365d')).total.tokens,year.total.tokens)
  const restored=harness(t,{interval:0})
  restored.saved.set('native-3',await download(h))
  await restored.launch();await restored.api('history');await restored.settle()
  assert.equal(restored.scans.length,0)
  assert((await restored.state()).historyReady)
  await h.api('refresh',{full:true});await h.settle()
  await h.tick(BJ+DAY+1)
  assert.deepEqual(h.history().slice(-2),[['native-3',365],['native-3',365]])
  assert.equal((await h.summary('365d')).begin,BJ-363*DAY)
})
test('History waits for normal refresh, coalesces callers, and cancels on source change',async t=>{
  const h=harness(t),first=defer(),year=defer()
  h.collect=(_,days)=>days===365?year.promise:first.promise
  await h.launch()
  await h.api('history');await h.api('history')
  assert((await h.state()).historyPending)
  assert.equal(h.scans.length,1)
  first.resolve(sample())
  while(h.scans.length<2)await turn()
  await h.api('history')
  assert.equal((await h.state()).scanDays,365)
  assert.equal((await h.summary('today')).total.n,2)
  h.collect=null
  await h.api('access',{ids:['codex']});year.resolve(sample(START,365));await h.settle()
  assert(h.scans[1].signal.aborted)
  assert.deepEqual(h.history(),[['native-3',30],['native-3',365],['native-2',30]])
  assert(!(await h.state()).historyReady)
  assert.equal(unpack(h.saved.get('native-3')).header.begin,BJ-29*DAY)
})
test('A failed year or a short export cannot replace a good month or label it as a year',async t=>{
  const h=harness(t)
  await h.launch();await h.settle()
  const initial=await h.state()
  for(const failure of [()=>{throw new Error('secret')},()=>sample()]){
    h.collect=failure
    await h.api('history');await h.settle()
    const s=await h.state()
    assert.equal(s.version,initial.version)
    assert(!s.historyReady&&!s.historyPending&&s.error&&!s.error.includes('secret'))
  }
  h.collect=null
  await h.api('history');await h.settle()
  assert((await h.state()).historyReady)
})
test('Annual data round trips through the editor and its daily patch without losing old rows',async t=>{
  const {decodeBase64,restoreHistory}=await import('../editor/bridge.js')
  const h=harness(t,{interval:0}),year=sample(START,365)
  year.header.n=5000
  year.columns=year.columns.map((col,k)=>Uint32Array.from({length:year.header.n},(_,i)=>i<3?col[i]:
    k===0?BJ-364*DAY:k===1||k===8?col[3]:i*k))
  h.collect=()=>year
  await h.launch();await h.api('history');await h.settle()
  const base=await decodeBase64((await download(h)).toString('base64'))
  h.collect=null
  await h.api('refresh');await h.settle()
  const s=await h.state()
  const delta=await decodeBase64(await h.api('part',{base:s.patch.base,version:s.version,index:0}))
  assert.deepEqual(restoreHistory(base,delta),unpack(await download(h)))
  const tooLong=pack({...year,header:{...year.header,begin:BJ-365*DAY}})
  assert.throws(()=>unpack(tooLong))
  await assert.rejects(decodeBase64(tooLong.toString('base64')))
})

test('Native startup waits for consent; revocation cancels a live scan and clears the view',async t=>{
  const h=harness(t,{grants:null})
  await h.launch();await h.settle()
  assert.deepEqual((await h.state()).access.selected,[])
  assert.deepEqual(h.history(),[])
  assert.equal((await h.api('refresh')).ok,false)
  assert.equal((await h.api('history')).ok,false)
  for(const ids of [null,['other'],['codex','codex'],['../codex']]){
    assert.equal((await h.api('access',{ids})).ok,false)
  }
  await h.tick(START+600)
  assert.equal(h.scans.length,0)
  const def=defer()
  h.collect=()=>def.promise
  assert.equal((await h.api('access',{ids:['codex','devin']})).ok,true)
  assert.deepEqual(h.history(),[['native-3',30]])
  assert.deepEqual((await h.summary()).access.selected,['devin','codex'])
  assert.equal((await h.api('access',{ids:[]})).ok,true)
  assert(h.scans[0].signal.aborted)
  def.resolve(sample(h.clock));await turn();await h.settle()
  assert.equal((await h.state()).parts,0)
  assert(!h.saved.has('native-3'))
  assert.deepEqual(h.storage.get('native-readers-v2'),[])
})

test('Saved compatibility settings cannot start scans or load old snapshots without reader consent',async t=>{
  for(const source of ['all','magpie','orca','native','native-31']){
    const h=harness(t,{source,grants:null})
    h.saved.set(source,pack(sample()))
    await h.launch();await h.tick(START+600)
    assert.deepEqual((await h.state()).access.selected,[])
    assert.equal((await h.state()).parts,0)
    assert.deepEqual(h.loads,[])
    assert.deepEqual(h.history(),[])
    assert.equal((await h.api('access',{ids:['codex']})).ok,true)
    await h.settle()
    assert.deepEqual(h.loads,['native-2'])
    assert.deepEqual(h.history(),[['native-2',30]])
  }
})

test('Old settings are ignored on upgrade and during refresh. Only authorized reader caches are used',async t=>{
  const h=harness(t,{source:'magpie',grants:['devin','agy']})
  const legacy=pack(sample(START-60))
  h.saved.set('magpie',legacy)
  await h.launch();await h.settle()
  assert.deepEqual((await h.state()).access.selected,['devin','agy'])
  const before=await h.state()
  await h.configure({source:'orca'});await h.settle()
  assert.deepEqual(await h.state(),before)
  await h.api('access',{ids:['codex']});await h.settle()
  assert.deepEqual(h.history(),[['native-5',30],['native-2',30]])
  assert.deepEqual(h.loads,['native-5','native-2'])
  assert.strictEqual(legacy,h.saved.get('magpie'))
  assert.deepEqual((await h.state()).access.selected,['codex'])
  assert.equal((await h.state()).source,'native-2')
})

test('Bot usage rolls up across tools, follows repricing and updates on ownership changes',async t=>{
  const h=harness(t)
  let owner='bot-a'
  h.collect=(scope,days)=>{
    const data=sample(h.clock,days,scope)
    const {header}=data
    header.bots=[['bot-a','开发'],['bot-b','测试']]
    header.sourceKey=owner
    header.dims[0].push(owner)
    header.dims[1].push('bot-a')
    return data
  }
  await h.launch();await h.settle()
  const before=await h.summary()
  assert.equal(before.bots[0].tokens,before.total.tokens)
  assert.equal(before.bots[0].n,2)
  assert.equal(before.bots[1].n,0)
  await h.api('rate',{name:'SWE-2.1',value:[1e6,2e6,3e6,4e6]})
  const after=await h.summary()
  assert.equal(after.bots[0].usd,after.total.usd)
  assert.equal(after.bots[0].manual,1)
  owner='bot-b'
  await h.tick(START+300)
  assert.deepEqual(h.history().map(x=>x[1]),[30,1,30])
  assert.deepEqual((await h.summary('30d')).bots.map(b=>[b.id,b.n]),[['bot-b',2],['bot-a',1]])
  assert.equal((await h.summary('yesterday')).bots[0].id,'bot-b')
  await h.api('access',{ids:[]});await h.settle()
  assert.equal((await h.summary()).total.n,0)
  assert.deepEqual((await h.summary()).bots,[])
})

test('An incomplete native read cannot displace a complete snapshot',async t=>{
  const h=harness(t)
  await h.launch();await h.settle()
  const before=await h.state(),saved=h.saved.get('native-3')
  h.collect=(scope,days)=>{
    const next=sample(h.clock,days,'native-1')
    next.header.incomplete=true
    return next
  }
  await h.tick(START+301)
  assert.equal((await h.state()).version,before.version)
  assert.match((await h.state()).error,/部分会话/)
  assert.strictEqual(h.saved.get('native-3'),saved)
  assert.deepEqual(h.history().slice(-2),[['native-3',1],['native-3',30]])
})
