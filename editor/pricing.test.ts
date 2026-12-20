import { assert, test } from 'orca/testing'
import { quoteRows, PRICE_UNIT, UNQUOTED, NO_PRICE } from './pricing.js'

function cost(mode='list', change={}, custom=false){
 const r={at:'2026-12-09T00:00:00-08:00',agent:'Devin',name:'SWE-2.1',path:'本地会话',effort:'max',input:1e6,output:1e6,read:1e6,write:0,recorded:UNQUOTED,...change}
 const h={n:1,agents:[r.agent],dims:[[0,r.name,r.effort,'正常',r.path]]}
 const columns=[Date.parse(r.at)/1000,0,r.input,r.output,r.read,r.write,0,0,0,r.recorded].map(v=>new Uint32Array([v]))
 const rates=custom?new Map([[r.name,[0,0,0,0]]]):new Map()
 return quoteRows(h,columns,rates,mode).values[0]
}
test('Published SWE-2.1 list as equivalent value, no charge for included usage',()=>{
 assert.equal(cost(),12.2*PRICE_UNIT)
 assert.equal(cost('list',{input:0,output:0,read:1}),20)
 assert.equal(cost('included'),0)
 assert.equal(cost('list',{at:'2026-12-01T00:00:00Z'}),12.2*PRICE_UNIT)
})
test('Trial and enterprise rates follow Pacific dates at second precision',()=>{
 const end={at:'2027-01-31T00:00:00-08:00'}, before={at:'2026-12-08T23:59:59-08:00'}
 assert.equal(cost('trial',before),0)
 assert.equal(cost('enterprise',before),305000000)
 for(const mode of ['trial','enterprise']){
   assert.equal(cost(mode),305000000)
   assert.equal(cost(mode,{at:'2027-01-30T23:59:59-08:00'}),305000000)
   assert.equal(cost(mode,end),1220000000)
   assert.equal(cost(mode,{input:0,output:0,read:1}),5)
 }
})
test('Respect recorded zero, custom rates, provider, path, variants and unknown write price',()=>{
 assert.equal(cost('list',{recorded:0}),0)
 assert.equal(cost('list',{recorded:123},true),12300)
 assert.equal(cost('list',{},true),0)
 for(const row of [{name:'SWE-2'},{name:'SWE-2.1 Ultrafast'},{effort:'ultrafast'},{agent:'Other'},{path:'Magpie 网关'},{write:5}])
   assert.equal(cost('list',row),NO_PRICE)
})

test('Local price cards distinguish listed, long context, custom, missing and recorded zero',()=>{
 const models=['GPT-6.3 Astra','Gemini 4 Neon','GPT-6.3 Astra Fast','Claude Opus 5.5']
 const header={n:6,native:['codex','agy','claude'],agents:['Codex'],dims:models.map(m=>[0,m,'','正常','本地会话'])}
 const data=[
  [0,0,2000,1000,270000,0,0,0,0,UNQUOTED],
  [0,0,2001,1000,270000,0,0,0,0,UNQUOTED],
  [0,1,1000000,1000000,1000000,0,0,0,0,UNQUOTED],
  [0,2,10,10,10,0,0,0,0,UNQUOTED],
  [0,1,10,10,10,0,0,0,0,0],
  [0,3,1000000,1000000,1000000,1000000,0,0,0,UNQUOTED]
 ]
 const columns=data[0].map((_,i)=>Uint32Array.from(data,r=>r[i]))
 const q=quoteRows(header,columns,new Map())
 assert.equal(q.values[0],16400000)
 assert.equal(q.values[1],30801600)
 assert.equal(q.origins[1],9)
 assert.equal(q.values[2],1815000000)
 assert.equal(q.values[3],NO_PRICE)
 assert.equal(q.values[4],0)
 assert.equal(q.values[5],2920000000)
 const changed=quoteRows(header,columns,new Map([['Gemini 4 Neon',[1e6,0,0,0]]]))
 assert.equal(changed.values[2],PRICE_UNIT)
 assert.equal(changed.values[4],0)
 assert.equal(quoteRows({...header,native:undefined},columns,new Map()).values[0],NO_PRICE)
})

test('Helium uses the Standard API rate for Antigravity and API snapshot labels',()=>{
 const names=['Gemini 4 Helium','Gemini helium','Gemini Helium','Gemini 4 Helium Fast']
 const rows=[
  [0,0,1e6,1e6,1e6,0,0,0,0,UNQUOTED],
  [0,1,0,0,3,0,0,0,0,UNQUOTED],
  [0,2,5,2,2,0,0,0,0,UNQUOTED],
  [0,0,5,2,2,1,0,0,0,UNQUOTED],
  [0,3,5,2,2,0,0,0,0,UNQUOTED],
  [0,0,5,2,2,0,0,0,0,0],
  [0,0,5,2,2,0,0,0,0,123]
 ]
 const h={n:rows.length,native:['agy'],agents:['Antigravity CLI'],dims:names.map(m=>[0,m,'','正常','本地会话'])}
 const c=rows[0].map((_,i)=>Uint32Array.from(rows,r=>r[i]))
 const q=quoteRows(h,c,new Map())
 assert.deepEqual([...q.values],[907500000,23,2265,NO_PRICE,NO_PRICE,0,12300])
 assert.deepEqual([...q.origins],[8,8,8,0,0,0,0])
 const custom=quoteRows(h,c,new Map([[names[0],[1e6,0,0,0]]]))
 assert.equal(custom.values[0],PRICE_UNIT)
 assert.equal(custom.values[5],0)
 assert.equal(custom.values[6],12300)
})
