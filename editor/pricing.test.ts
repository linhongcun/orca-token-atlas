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
