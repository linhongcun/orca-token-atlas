import { assert, test } from 'orca/testing'
import { daySpan, trendTimeline } from './trend.js'

const day=86400
const midnight=(s:string)=>Date.parse(s+'T00:00:00+08:00')/1000

test('A rolling year covers every Beijing date exactly once, including leap day',()=>{
  const start=midnight('2023-12-20'), end=start+365*day
  const {period,ranges,byDay}=trendTimeline(start,end,end-1)
  assert.equal(period,'month')
  assert.equal(ranges.length,13)
  assert.equal(daySpan(ranges[0].start,ranges[0].end),'2023-12-20 – 2023-12-31')
  assert.equal(daySpan(ranges[2].start,ranges[2].end),'2024-02-01 – 2024-02-29')
  assert.equal(daySpan(ranges[12].start,ranges[12].end),'2024-12-01 – 2024-12-18')
  assert.equal(ranges[0].start,start)
  assert.equal(ranges[12].end,end)
  for(let i=0;i<365;i++){
    const t=start+i*day, b=ranges[byDay![i]]
    assert.ok(b.start<=t && b.end>=t+day)
    if(t+day===b.end&&i<364)assert.equal(ranges[byDay![i+1]].start,b.end)
  }
})

test('Weekly ranges use Monday boundaries and clip partial weeks at both ends',()=>{
  const start=midnight('2026-12-27'),end=start+31*day
  const {period,ranges,byDay}=trendTimeline(start,end,end-1)
  assert.equal(period,'week')
  assert.equal(daySpan(ranges[0].start,ranges[0].end),'2026-12-27')
  assert.equal(daySpan(ranges[1].start,ranges[1].end),'2026-12-28 – 2027-01-03')
  assert.equal(daySpan(ranges[5].start,ranges[5].end),'2027-01-25 – 2027-01-26')
  assert.deepEqual(Array.from(byDay!.slice(0,9)),[0,1,1,1,1,1,1,1,2])
  assert.equal(trendTimeline(start,start+90*day,end).period,'week')
  assert.equal(trendTimeline(start,start+91*day,end).period,'month')
})

test('Short windows keep existing sub-day and daily intervals',()=>{
  const start=midnight('2026-12-18')
  for(const [days,secs,count] of [[1,3600,24],[2,7200,24],[7,21600,28],[14,43200,28],[30,day,30]]){
    const {ranges,secs:step,byDay}=trendTimeline(start,start+days*day,start+days*day)
    assert.equal(step,secs)
    assert.equal(ranges.length,count)
    assert.equal(ranges[count-1].end,start+days*day)
    assert.equal(byDay,null)
  }
  const current=trendTimeline(start,start+day,start+3600)
  assert.equal(current.ranges.length,7)
  assert.equal(current.ranges[6].start,start+3600)
})
