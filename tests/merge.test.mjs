import assert from 'node:assert/strict'
import test from 'node:test'
import { mergeToday } from '../merge.mjs'
import { unpack, pack, aggregate } from '../usage.mjs'

const day = 86400, t = Date.parse('2026-12-18T00:00:00+08:00')/1000
const H = n => n.toString(16).padStart(24,'0')
const dim = (i,m) => [i,m,'','正常','本地会话']
const row = (dt,d,s,i,cost) => [t+dt,d,i,i+1,i+2,i+3,i+4,i+5,s,cost]
function make(header, rows) {
  return {
    header:{schema:2,at:t+90,begin:t,sources:[],agents:[],dims:[],n:rows.length,orca:0,warnings:[],...header},
    columns:Array.from({length:10},(_,j)=>Uint32Array.from(rows,r=>r[j]))
  }
}
const full = make({
  begin:t-day*29,at:t+30,orca:2,
  sources:['Orca · a','Orca · b','Codex','old'], agents:['Devin','Devin','Codex','old'],
  dims:[dim(0,'SWE'),dim(1,'SWE'),dim(2,'GPT'),dim(3,'obsolete')],
  sessionKeys:['',H(1),H(2),H(3),H(4)],warnings:['A'], private:'not shared'
}, [row(25,1,2,1,50),row(0,3,4,2,99),row(-1,0,1,3,10),row(-2,2,3,4,0),row(-day*29,1,2,5,0xffffffff)])
const today = make({
  orca:3, sources:['Orca · b','Orca · a','Orca · c','CLI','Codex'],
  agents:['Devin','Devin','Devin','CLI','Codex'],
  dims:[dim(2,'SWE'),dim(0,'SWE'),dim(1,'SWE'),dim(4,'GPT'),dim(3,'New')],
  sessionKeys:['',H(3),H(5),H(1),H(2)],warnings:['A','B']
}, [row(88,0,2,9,123),row(25,1,4,8,14),row(25,2,3,7,16),row(12,3,1,6,200),row(0,4,0,5,0)])

function expanded({header:h,columns:c}) {
  return Array.from({length:h.n},(_,j)=>{
    const [src,...desc]=h.dims[c[1][j]]
    const r=c.map(col=>col[j])
    r[1]=[h.sources[src],h.agents[src], ...desc]
    r[8]=h.sessionKeys[c[8][j]]
    return r
  })
}
test('Reconcile reordered sources, overlapping sessions, changed metrics and same-second rows',()=>{
  const copy=structuredClone([full,today])
  const merged=mergeToday(full,today)
  assert.deepEqual([full,today],copy)
  assert.equal(merged.header.n,8)
  assert.deepEqual(merged.header.sources,['Orca · a','Orca · b','Orca · c','Codex','CLI'])
  assert.equal(merged.header.orca,3)
  assert.equal(merged.header.sessionKeys.length,5)
  assert.equal(merged.header.dims.length,5)
  assert(!('private' in merged.header))
  assert.deepEqual(merged.header.warnings,['A','B'])
  assert.deepEqual(expanded(merged),[...expanded(today),...expanded(full).slice(2)])
  assert.deepEqual(mergeToday(merged,today),merged)
  const safe=unpack(pack(merged))
  assert(!('sessionKeys' in safe.header))
  assert.deepEqual(safe.columns,merged.columns)
  assert.deepEqual(aggregate(safe,new Map(),'today',t).total,aggregate(today,new Map(),'today',t).total)
  assert.deepEqual(aggregate(safe,new Map(),'yesterday',t).total,aggregate(full,new Map(),'yesterday',t).total)
})
test('Empty days are valid unless they would erase an existing day, anonymous rows need no hash',()=>{
  const history=make({begin:t-day*29,sources:['CLI'],agents:['CLI'],dims:[dim(0,'Other')]},[row(-1,0,0,3,4)])
  const empty=make({},[])
  assert.equal(mergeToday(history,empty).header.n,1)
  assert.deepEqual(mergeToday(history,empty).header.sessionKeys,[''])
  assert.equal(mergeToday(history,today).header.n,today.header.n+1)
  assert.throws(()=>mergeToday(full,empty))
})
test('Bot attribution survives daily replacement, directory changes and the editor patch',async()=>{
  const {decodeBase64,restoreHistory}=await import('../editor/bridge.js')
  const source={sources:['Codex'],agents:['Codex'],sessionKeys:['']},base=dim(0,'GPT')
  const history=make({...source,begin:t-364*day,
    bots:[['a','旧名称'],['b','历史'],['c','过期']],
    dims:[[...base,'a'],[...base,'b'],[...base,'c'],base]
  },[row(9,2,0,5,52),row(-1,0,0,8,12),row(-day,1,0,45,130),row(-day*364,3,0,82,5)])
  const update=make({...source,bots:[['d','同名'],['a','同名'],['idle','本月空闲']],
    dims:[[...base,'d'],[...base,'a'],base]
  },[row(25,1,0,9,25),row(12,0,0,14,100),row(7,2,0,2,0xffffffff)])
  const remap={},merged=mergeToday(history,update,remap)
  assert.deepEqual(merged.header.bots,[...update.header.bots,['b','历史']])
  assert.equal(merged.header.dims.length,4)
  assert.deepEqual(expanded(merged),[...expanded(update),...expanded(history).slice(1)])
  assert.deepEqual(mergeToday(merged,update),merged)
  const prefix={header:{...merged.header,n:update.header.n,remap},
    columns:merged.columns.map(c=>c.slice(0,update.header.n))}
  const decode=d=>decodeBase64(pack(d).toString('base64'))
  assert.deepEqual(restoreHistory(await decode(history),await decode(prefix)),unpack(pack(merged)))
  const yearly=aggregate(merged,new Map(),'365d',t)
  assert.deepEqual(yearly.bots.map(b=>[b.id,b.name,b.n]),[
    ['','未归属',2],['b','历史',1],['a','同名 · 1',2],['d','同名 · 2',1],['idle','本月空闲',0]
  ])
  for(const range of ['today','yesterday','7d','30d','365d']){
    const {bots,total}=aggregate(merged,new Map(),range,t)
    for(const k of ['tokens','n','priced','input','cache'])
      assert.equal(bots.reduce((sum,g)=>sum+g[k],0),total[k])
    assert(Math.abs(bots.reduce((sum,g)=>sum+g.usd,0)-total.usd)<1e-10)
  }
})
test('Unlinked usage stays separate from Bot rows, malformed references fail on every input path',async()=>{
  const {decodeBase64}=await import('../editor/bridge.js')
  const {bots,total}=aggregate(today,new Map(),'today',t)
  assert.deepEqual(bots,[{...total,id:'',name:'未归属'}])
  const wrong=structuredClone(today)
  wrong.header.bots=[['real','Bot']]
  wrong.header.dims[0].push('missing')
  const bytes=pack(wrong)
  assert.throws(()=>unpack(bytes), /format/)
  await assert.rejects(decodeBase64(bytes.toString('base64')), /format/)
  assert.throws(()=>mergeToday(full,wrong), /快照/)
})
test('Fail closed on a different day, invalid tables, source/session conflict or unsorted rows',()=>{
  for (const corrupt of [
    x=>{x.header.at=t+day}, x=>{x.header.at=t+10}, x=>{x.header.begin+=day},
    x=>{x.header.schema=1}, x=>{x.header.agents[0]='changed'},
    x=>{x.header.sources[1]=x.header.sources[0]}, x=>{x.header.orca=1},
    x=>{x.header.sessionKeys[1]='raw-session'}, x=>{x.header.sessionKeys[1]=H(1)},
    x=>{delete x.header.sessionKeys}, x=>{x.header.sessionKeys[1]=H(4)},
    x=>{x.columns[8][1]=3}, x=>{x.columns[8][0]=42}, x=>{x.columns[1][0]=42},
    x=>{x.columns[0][0]=t+3}, x=>{x.columns[0][4]=t-1}, x=>{x.columns.pop()},
    x=>{x.columns[3]=new Uint32Array(2)}, x=>{x.header.dims[3][0]=9}
  ]) {
    const bad=structuredClone(today)
    corrupt(bad)
    assert.throws(()=>mergeToday(full,bad), /快照/,String(corrupt))
  }
})
