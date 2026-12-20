const hour=3600, day=24*hour, zone=8*hour;

// A recorded request can have zero tokens, a zero price or no price at all.
// Presence in the bucket, not its value or annual rank, decides membership.
export function modelsInBin(models,values){
  return models.filter(k=>Object.hasOwn(values,k.name))
    .sort((a,b)=>values[b.name]-values[a.name]);
}

// Boundaries are Unix seconds, clipped to [start,end) at Beijing midnight.
// Days are indexed once so the row loop never constructs Date objects.
export function trendTimeline(start,end,at,hasDaily=false){
  const days=(end-start)/day;
  const ranges=[];
  if(days<=30&&hasDaily){
    for(let t=start;t<end;t+=day)ranges.push({start:t,end:t+day});
    return {ranges,secs:day,byDay:null,period:'day'};
  }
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

// Use Monday-aligned columns, with no cells outside the selected Beijing dates.
// On narrow screens wrap whole weeks, keeping the same column width on each row.
export function calendarLayout(start,end,limit=53){
  const weekday=(new Date((start+zone)*1000).getUTCDay()+6)%7;
  const days=(end-start)/day;
  const weeks=Math.ceil((weekday+days)/7);
  const columns=Math.ceil(weeks/Math.ceil(weeks/limit));
  const strips=[];
  for(let i=0;i<days;i++){
    const t=start+i*day, slot=weekday+i;
    const column=Math.floor(slot/7)%columns, row=slot%7;
    if(!i||(!column&&!row))strips.push({months:[],cells:[]});
    const {months,cells}=strips[strips.length-1];
    const local=new Date((t+zone)*1000);
    if(!cells.length||local.getUTCDate()===1){
      // Reserve space for the label even when the month starts in the last week.
      const x=Math.max(0,Math.min(column,columns-3));
      // When the edge is too short for two labels, keep the full month.
      if(months.length&&column<3)months.pop();
      if(!months.length||x-months[months.length-1].column>=3){
        months.push({column:x,month:local.getUTCMonth()+1});
      }
    }
    cells.push({i,t,column,row});
  }
  return {columns,strips};
}
