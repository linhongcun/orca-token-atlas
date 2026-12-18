const hour=3600, day=24*hour, zone=8*hour;

// Boundaries are Unix seconds, clipped to [start,end) at Beijing midnight.
// Days are indexed once so the row loop never constructs Date objects.
export function trendTimeline(start,end,at){
  const days=(end-start)/day;
  const ranges=[];
  if(days<=30){
    const today=days===1&&at>=start&&at<end, hours=(at-start)/hour;
    const secs=today&&hours<16?(hours<4?hour/6:hours<8?hour/4:hour/2):
      days===1?hour:days===2?hour*2:days<=7?hour*6:days<=14?hour*12:day;
    for(let t=start;t<end&&(!today||t<=at);t+=secs)ranges.push({start:t,end:t+secs});
    return {ranges,secs,byDay:null,period:'fixed'};
  }
  const period=days>90?'month':'week';
  const byDay=new Uint16Array(days);
  for(let t=start;t<end;){
    const date=new Date((t+zone)*1000);
    const next=period==='month'
      ? Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,1)/1000-zone
      : t+(7-(date.getUTCDay()+6)%7)*day;
    const stop=Math.min(next,end);
    byDay.fill(ranges.length,(t-start)/day,(stop-start)/day);
    ranges.push({start:t,end:stop});
    t=stop;
  }
  return {ranges,secs:null,byDay,period};
}

export function daySpan(start,end){
  const dayLabel=t=>new Date((t+zone)*1000).toISOString().slice(0,10);
  return end===start+day?dayLabel(start):dayLabel(start)+' – '+dayLabel(end-day);
}
