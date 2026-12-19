import { assert, test } from 'orca/testing'
import { addSpeed, speedStats, speedValue, speedText, speedHint, speedBasis } from './speed.js'

test('Speed weights by generation time, and never pools time with and without first-token clocks',()=>{
  const s=speedStats()
  addSpeed(s,100,0,2500,'正常')
  assert.equal(speedText(s),'≈40.0')
  assert.equal(speedBasis(s),'含等待估算')
  addSpeed(s,150,800,1800,'正常')
  addSpeed(s,90,600,3600,'正常')
  assert.deepEqual(s,{n:2,tokens:240,ms:4000,estimatedN:1,estimatedTokens:100,estimatedMs:2500})
  assert.equal(speedValue(s),60)
  assert.equal(speedText(s),'60.0')
  assert.equal(speedBasis(s),'扣除首字等待')
  assert.equal(speedText(s,true),'≈40.0')
  assert.equal(speedHint(s).includes('2 次计时'),true)
})

test('Buffered bursts use the full elapsed time, subsecond windows have a 500 ms floor',()=>{
  const s=speedStats()
  addSpeed(s,240,7984,8000,'正常')
  assert.equal(speedText(s),'≈30.0')
  addSpeed(s,600,0,499,'正常')
  assert.equal(s.estimatedN,1)
  addSpeed(s,50,125,625,'正常')
  assert.equal(speedValue(s),100)
  assert.equal(speedValue(s,true),30)
})

test('Invalid clocks, non-successes and empty outputs have no speed or estimate',()=>{
  const s=speedStats()
  for(const [out,f,l] of [[0,100,200],[-1,0,150],[100,1,1],[500,0,0],[4,9,1],[4,-2,9],[3,NaN,9],[3,0,Infinity],[NaN,7,8]])
    addSpeed(s,out,f,l,'正常')
  for(const status of ['取消','失败',''])for(const first of [0,1])addSpeed(s,100,first,500,status)
  assert.deepEqual(s,speedStats())
  assert.equal(Number.isNaN(speedValue(s)),true)
  assert.equal(speedText(s),'—')
  assert.equal(speedBasis(s),'')
  assert.equal(speedText(addSpeed(s,1,5,30005,'正常')),'<0.1')
})
