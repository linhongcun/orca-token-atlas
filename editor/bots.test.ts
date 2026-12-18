import {assert,test} from 'orca/testing'
import {botIndex} from './bots.js'

const a='000000000000000000000001',b='000000000000000000000002'
const common=[0,'SWE-2.1','','正常','本地会话']
const dims=[[...common,a],[...common,b],common]
const first=botIndex({bots:[[a,'研究'],[b,'研究']],dims})

test('Bot filter partitions one shared model/account and preserves unassigned traffic',()=>{
  assert.deepEqual(Array.from(first.byDim),[0,1,2])
  assert.equal(new Set(first.names).size,3)
  assert.equal(first.names[first.unknown],'未归属')
  const pick=(key:string,picks:number[]=[])=>Array.from(first.byDim).filter(i=>first.matches(i,key,picks))
  assert.deepEqual(pick('all'),[0,1,2])
  assert.deepEqual(pick('assigned'),[0,1])
  assert.deepEqual(pick('0'),[0])
  assert.deepEqual(pick('2'),[2])
  assert.deepEqual(pick('multi',[0,2]),[0,2])
})

test('Bot selection uses identity even on rename, reordering, or missing attribution',()=>{
  const next=botIndex({bots:[[b,'研究'],[a,'设计']],dims})
  assert.deepEqual(next.restore(first,'0',[]),{key:'1',picks:[]})
  assert.deepEqual(next.restore(first,'multi',[0,1]),{key:'multi',picks:[1,0]})
  const smaller=botIndex({bots:[[a,'研究']],dims:[common]})
  assert.deepEqual(smaller.restore(first,'2',[]),{key:'1',picks:[]})
  assert.deepEqual(smaller.restore(first,'multi',[0,1]),{key:'0',picks:[]})
  const legacy=botIndex({dims:[common]})
  assert.equal(legacy.enabled,false)
  assert.equal(legacy.restore(first,'assigned',[]).key,'all')
})
