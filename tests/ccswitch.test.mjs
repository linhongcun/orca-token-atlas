import test from 'node:test'
import assert from 'node:assert/strict'
import { nativeKey, nativeReaders, selectedReaders } from '../sources.mjs'
import { aggregate, DAY, pack, unpack, UNKNOWN } from '../usage.mjs'
import { dailyCount, decodeBase64, restoreHistory } from '../editor/bridge.js'
import { mergeToday } from '../merge.mjs'
import { service } from '../main.mjs'

const t=Date.parse('2026-07-01T00:00:00+08:00')/1000
const decode=d=>decodeBase64(pack(d).toString('base64'))
const daily=(model,count,success=count)=>[0,model,'','日汇总','CC Switch','',count,success]
function usage(dims,rows,days=365){
  const header={schema:2,begin:t-(days-1)*DAY,at:t+7200,n:rows.length,orca:0,warnings:[],
    native:['claude','ccswitch'],sources:['Claude Code'],agents:['Claude Code'],dims,
    bots:[['a','Agent']],sessionKeys:['']}
  return {header,columns:Array.from({length:10},(_,k)=>Uint32Array.from(rows,r=>r[k]))}
}
const detail=[0,'Claude Opus 4.8','','正常','本地会话','a']
const month=usage([detail,daily('Claude Opus 4.8',20,18),daily('unpriced',3)],[
  [t+3600,0,20,100,160,0,1000,3000,0,500000],
  [t-DAY,1,1e6,1e6,1e6,1e6,0,0,0,UNKNOWN],
  [t-32*DAY,2,2,10,0,0,0,0,0,UNKNOWN]
])

test('CC Switch grants are independent and old selections keep their cache keys',()=>{
  const previous=['devin','codex','agy','claude','pi']
  assert.deepEqual(selectedReaders(previous),previous)
  assert.deepEqual(nativeReaders('native-31'),previous)
  assert.deepEqual(nativeReaders('native-32'),['ccswitch'])
  assert.equal(nativeKey([...previous,'ccswitch']),'native-63')
  assert.deepEqual(nativeReaders('native-63'),[...previous,'ccswitch'])
})

test('Daily rows weight request counts and daily totals without synthetic hourly or speed data',()=>{
  const {total,models,sources,bots,days,hours}=aggregate(month,new Map(),'365d',t)
  assert.equal(dailyCount(detail),0)
  assert.equal(dailyCount(month.header.dims[1]),20)
  assert.equal(total.n,24)
  assert.equal(total.daily,23)
  assert.equal(total.tokens,4000292)
  assert.equal(total.usd,37.25)
  assert.equal(total.priced,21)
  assert.equal(total.standard,20)
  assert.equal(total.speed.n,1)
  assert.equal(total.speed.tokens,100)
  assert.equal(total.speedText,'50.0')
  assert.equal(total.input,3000182)
  assert.equal(total.cache,1000160)
  assert.equal(days.at(-2),4e6)
  assert.equal(days.at(-33),12)
  assert.equal(hours[0],0)
  assert.equal(hours.reduce((a,b)=>a+b),280)
  assert.deepEqual(models.map(g=>[g.n,g.daily,g.priced]),[[21,20,21],[3,3,0]])
  assert.deepEqual(sources[0],{...total,name:'Claude Code'})
  assert.deepEqual(bots.map(g=>[g.id,g.n,g.daily]),[['',23,23],['a',1,0]])
  assert.equal(aggregate(month,new Map(),'today',t).total.daily,0)
  const yesterday=aggregate(month,new Map(),'yesterday',t)
  assert.equal(yesterday.total.n,20)
  assert.equal(yesterday.total.speedText,'—')
  assert.equal(yesterday.total.usd,36.75)
  assert(!yesterday.hours.some(Boolean))
})

test('Custom prices cover the entire rollup and context thresholds stay per request',()=>{
  const model='GPT-6.3 Astra'
  const d=usage([[0,model,'','正常','本地会话'],daily(model,1000)],[
    [t+1,0,1e6,1e6,0,0,0,0,0,UNKNOWN],
    [t-DAY,1,1e6,1e6,0,0,0,0,0,UNKNOWN]
  ])
  assert.equal(aggregate(d,new Map(),'today',t).total.usd,76)
  assert.equal(aggregate(d,new Map(),'yesterday',t).total.usd,48)
  const rates=new Map([[model,[1000e6,4000e6,0,0]]])
  const {total}=aggregate(d,rates,'yesterday',t)
  assert.equal(total.usd,5000)
  assert.equal(total.manual,1000)
  assert.equal(total.priced,1000)
})

test('Incremental replacement and the editor patch keep daily totals exactly once',async()=>{
  const next=usage([detail],[[t+7100,0,10,80,0,0,1000,3000,0,UNKNOWN]],1)
  const remap={},merged=mergeToday(month,next,remap)
  const prefix={header:{...merged.header,n:1,remap},columns:merged.columns.map(c=>c.slice(0,1))}
  const restored=restoreHistory(await decode(month),await decode(prefix))
  assert.deepEqual(restored,unpack(pack(merged)))
  assert.deepEqual(mergeToday(merged,next),merged)
  const {total}=aggregate(restored,new Map(),'365d',t)
  assert.equal(total.daily,23)
  assert.equal(total.n,24)
  assert.equal(total.tokens,4000102)
  assert.equal(total.speedText,'40.0')
})

test('Malformed daily dimensions and synthetic request metadata fail on all snapshot paths',async()=>{
  const next=usage([detail],[[t,0,1,2,0,0,0,0,0,UNKNOWN]],1)
  for(const corrupt of [
    ...[0,-1,1.1,0x100000000,'5',null].map(v=>d=>{d[6]=v}),
    ...[-1,1.5,21,'1',null].map(v=>d=>{d[7]=v}),
    d=>{d[5]='a'},d=>{d[3]='正常'},d=>{d[4]='本地会话'},
    (d,h)=>{h.sources[0]='Codex'},(d,h)=>{h.agents[0]='Codex'},
    (d,h,c)=>{c[0][1]=t},(d,h,c)=>{c[0][1]++},
    ...[6,7,8,9].map(k=>(d,h,c)=>{c[k][1]=1})
  ]){
    const bad=structuredClone(month)
    corrupt(bad.header.dims[1],bad.header,bad.columns)
    assert.throws(()=>unpack(pack(bad)))
    await assert.rejects(decode(bad))
    assert.throws(()=>mergeToday(bad,next))
  }
})

test('The worker keeps an opted-in year, incremental history warnings, and separate reader scopes',async tctx=>{
  const handlers=new Map(),scans=[],storage=new Map([['native-readers-v2',['claude']]])
  const sub={dispose(){}}
  const orca={
    commands:{register:()=>sub},host:{call:async()=>{}},
    panels:{post(){},handle(name,fn){handlers.set(name,fn);return sub}},
    settings:{get:async()=>({}),onDidChange:()=>sub},
    storage:{get:async k=>storage.get(k),set:async(k,v)=>storage.set(k,v)}
  }
  const worker=service(orca,{
    load:async()=>null,save:async()=>{},
    async scan(scope,days){
      scans.push([scope,days])
      const native=nativeReaders(scope)
      const historical=native.includes('ccswitch')&&days>1
      const data=historical?usage([daily('Claude Opus 4.8',20)],
        [[t-DAY,0,1e6,0,0,0,0,0,0,UNKNOWN]],days):
        usage([detail],[[t,0,1,2,0,0,0,0,0,UNKNOWN]],days)
      data.header.native=native
      if(historical)data.header.warnings=['部分 CC Switch 日汇总格式异常，已跳过。']
      return data
    }
  },()=>t+7200)
  tctx.after(()=>worker.stop())
  async function ask(name,options){
    const result=await handlers.get(name)(options)
    await worker.settle()
    return result
  }
  await worker.launch();await worker.settle()
  assert.deepEqual((await ask('state')).access.selected,['claude'])
  await ask('history')
  await ask('access',{ids:['claude','ccswitch']})
  await ask('refresh')
  const summary=await ask('summary',{range:'365d'})
  assert.equal(summary.total.daily,20)
  assert.equal(summary.total.n,21)
  assert.equal(summary.warnings.length,1)
  await ask('access',{ids:['claude']})
  assert.equal((await ask('summary',{range:'30d'})).total.daily,0)
  await ask('access',{ids:['ccswitch']})
  assert.equal((await ask('summary',{range:'365d'})).total.daily,20)
  assert.deepEqual(scans,[['native-8',30],['native-8',365],['native-40',365],['native-40',1],
    ['native-8',30],['native-32',365]])
})
