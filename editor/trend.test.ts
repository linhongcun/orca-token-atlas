import { assert, test } from 'orca/testing'
import { calendarLayout, daySpan, modelsInBin, trendTimeline } from './trend.js'

const day=86400
const midnight=(s:string)=>Date.parse(s+'T00:00:00+08:00')/1000

test('Monthly model breakdown keeps earlier models outside the annual leaders',()=>{
  const models=Array.from({length:34},(_,i)=>({name:'model-'+i}))
  const amounts=Object.assign(Object.create(null),{'model-33':550,'model-8':120,'model-10':400})
  const july=modelsInBin(models,amounts)
  assert.deepEqual(july,[models[33],models[10],models[8]])
  assert.equal(models[0].name,'model-0')
  assert.deepEqual(modelsInBin(models,{}),[])
})

test('Keep present zero and unpriced models separate from absent ones, even for unusual names',()=>{
  const models=['toString','free','no rate','unknown'].map(name=>({name}))
  assert.deepEqual(modelsInBin(models,{free:0,'no rate':0,unknown:3}),[models[3],models[1],models[2]])
})

test('Heatmap preserves all 365 Beijing dates, including the first partial week and leap day',()=>{
  const start=midnight('2023-12-20'),end=midnight('2024-12-19')
  const {columns,strips}=calendarLayout(start,end)
  assert.equal(columns,53)
  assert.equal(strips.length,1)
  const {months,cells}=strips[0]
  assert.equal(cells.length,365)
  assert.deepEqual(cells[0],{i:0,t:start,column:0,row:2})
  assert.deepEqual(cells[364],{i:364,t:end-day,column:52,row:2})
  assert.equal(cells.find(c=>c.t===midnight('2024-02-29'))!.row,3)
  assert.equal(months.find(m=>m.month===1)!.column,2)
  for(const [i,cell] of cells.entries()){
    assert.equal(cell.t,start+i*day)
    assert.equal(cell.column*7+cell.row,i+2)
  }
})

test('A compact calendar wraps complete weeks without dropping or duplicating dates',()=>{
  for(let dow=0;dow<7;dow++){
    const start=midnight('2026-12-14')+dow*day
    for(const count of [91,182,210,364,365]){
      const {columns,strips}=calendarLayout(start,start+count*day,27)
      assert.ok(columns<=27)
      const cells=strips.flatMap(s=>s.cells)
      assert.equal(cells.length,count)
      for(const [i,cell] of cells.entries()){
        assert.equal(cell.t,start+i*day)
        assert.equal(cell.row,(dow+i)%7)
        assert.equal(cell.column,Math.floor((dow+i)/7)%columns)
      }
      for(const {months} of strips){
        for(const [i,m] of months.entries()){
          assert.ok(m.column>=0&&m.column+3<=columns)
          if(i)assert.ok(m.column-months[i-1].column>=3)
        }
      }
    }
  }
})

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

test('Daily rollups never appear in a midnight hour, even on a single day',()=>{
  const start=midnight('2026-06-05')
  for(const days of [1,2,7,14,30]){
    const end=start+days*day
    const t=trendTimeline(start,end,end,true)
    assert.equal(t.period,'day')
    assert.equal(t.ranges.length,days)
    assert.deepEqual(t.ranges[0],{start,end:start+day})
    assert.equal(t.ranges.at(-1)?.end,end)
  }
  assert.equal(trendTimeline(start,start+day,start+day).ranges.length,24)
  assert.equal(trendTimeline(start,start+365*day,start+365*day,true).period,'month')
})
