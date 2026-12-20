import {gzip, gzipSync, gunzipSync} from 'node:zlib';
import {promisify} from 'node:util';
import {botLabels,dailyCount,requestOnly,validDimensions,validRow} from './editor/bridge.js';
import {PRICE_UNIT,isSweQuote,NO_PRICE,SWE_MODES,quoteRows,sweListCost} from './editor/pricing.js';
import {speedStats,addSpeed,speedText,speedHint} from './editor/speed.js';

export const DAY=86400, UNKNOWN=0xffffffff, PART=512*1024;
export const midnight=t=>Math.floor((t+28800)/DAY)*DAY-28800;
export const now=()=>Math.floor(Date.now()/1000);
export const clock=t=>new Date((t+28800)*1000).toISOString().slice(5,16).replace('T',' ').replace('-','/');
const limit=96*1024*1024;
export function unpack(binary){
  const bytes=gunzipSync(binary,{maxOutputLength:limit}), end=bytes.indexOf(10);
  if(end<1||end>32*1024*1024)throw Error('header');
  const header=JSON.parse(bytes.subarray(0,end).toString());
  const {schema,n,begin,at,sources,agents}=header;
  const offset=(end+4)&~3;
  if(schema!==2||!Number.isInteger(n)||n<0||offset+40*n!==bytes.length||
     !Number.isInteger(at)||!Number.isInteger(begin)||midnight(begin)!==begin||
     begin<0||at<begin||at>0xffffffff||at-begin>=365*DAY||
     !Array.isArray(sources)||sources.length>2048||
     !Array.isArray(agents)||agents.length!==sources.length||
     ![...agents,...sources].every(x=>typeof x==='string'&&x.length<=512)||
     !validDimensions(header))throw Error('format');
  const columns=Array.from({length:10},(_,i)=>new Uint32Array(bytes.buffer,bytes.byteOffset+offset+n*4*i,n));
  const [t]=columns;
  for(let i=0;i<n;i++)if(!validRow(header,columns,i)||(i&&t[i]>t[i-1]))throw Error('rows');
  return {header,columns};
}

// Keep the per-run session hash table and the random salt in memory only.
function encode({header,columns}){
  const {sessionKeys,sourceKey,...safe}=header;
  const meta=Buffer.from(JSON.stringify(safe)+'\n');
  const size=((meta.length+3)&~3)+header.n*40;
  if(size>limit||meta.length-1>32*1024*1024)throw Object.assign(new Error('size'),
    {publicMessage:'用量记录超出快照容量，请在「本地来源」中减少勾选的工具。'});
  const buffer=Buffer.alloc(size);
  meta.copy(buffer);
  let offset=(meta.length+3)&~3;
  for(const a of columns){
    Buffer.from(a.buffer,a.byteOffset,a.byteLength).copy(buffer,offset);
    offset+=a.byteLength;
  }
  return buffer;
}
const compress=promisify(gzip);
export const pack=data=>gzipSync(encode(data),{level:3});
export const packAsync=data=>compress(encode(data),{level:3});
export function validRate(input){
  return Array.isArray(input)&&input.length===4&&input.every(v=>Number.isSafeInteger(v)&&v>=0&&v<=1e12);
}
export function ratesFrom(value){
  return new Map(Array.isArray(value)?value.filter(e=>Array.isArray(e)&&typeof e[0]==='string'&&e[0].length<=512&&validRate(e[1])):[]);
}
function group(name){
  return {name,n:0,daily:0,only:0,tokens:0,usd:0,priced:0,manual:0,standard:0,swe:0,sweList:0,sweUsd:0,cache:0,input:0,speed:speedStats()};
}
function add(g,input,output,cache,price,origin,list,first,duration,status,daily){
  const count=daily||1;
  g.n+=count;g.daily+=daily;g.tokens+=input+output;g.input+=input;g.cache+=cache;
  if(!daily)addSpeed(g.speed,output,first,duration,status);
  if(price===NO_PRICE)return;
  g.priced+=count;g.usd+=price;
  if(origin===1)g.manual+=count;
  if(origin>=8)g.standard+=count;
  if(isSweQuote(origin)){g.swe+=count;g.sweList+=list;g.sweUsd+=price}
}
const ranked=m=>[...m.values()].sort((a,b)=>b.tokens-a.tokens||b.n-a.n);
function named(groups,key){
  if(!groups.has(key))groups.set(key,group(key));
  return groups.get(key);
}
export function aggregate(data,rates,range='today',ts=now(),sweMode='list',quotes){
  const len=range==='365d'?365:range==='30d'?30:range==='7d'?7:1;
  const start=midnight(ts)-(range==='yesterday'?1:len-1)*DAY,stop=start+len*DAY;
  const total=group('全部'),byModel=new Map(),bySource=new Map(),byBot=new Map(),hours=Array(24).fill(0),days=Array(len).fill(0);
  const onlyHours=Array(24).fill(0),onlyDays=Array(len).fill(0);
  if(data){
    const {header:h,columns:[T,D,I,O,C,W,F,L,S]}=data;
    for(const [id,name] of botLabels(h.bots))byBot.set(id,{id,...group(name)});
    // Resolve the directory once per dimension, never once per request. Unlinked
    // requests can come from non-Bot sessions or from missing session metadata.
    const unassigned={id:'',...group('未归属')};
    const botGroups=h.dims.map(d=>byBot.get(d[5])||unassigned);
    const {values,origins}=quotes||quoteRows(h,data.columns,rates,sweMode);
    for(let i=0;i<h.n;i++){
      if(T[i]<start)break;
      if(T[i]>=stop)continue;
      const d=D[i],[src,model,,status]=h.dims[d],input=I[i]+C[i]+W[i],tokens=input+O[i];
      if(requestOnly(h.dims[d])){
        for(const g of [total,named(byModel,model),named(bySource,h.sources[src]),botGroups[d]]){
          g.n++;g.only++;
          if(S[i])(g.onlySessions??=new Set()).add(S[i]);
        }
        onlyHours[Math.floor((T[i]-start)/3600)%24]++;
        onlyDays[Math.floor((T[i]-start)/DAY)]++;
        continue;
      }
      const origin=origins[i],usd=values[i],list=origin>=2?sweListCost(I[i],O[i],C[i]):0;
      const daily=dailyCount(h.dims[d]);
      add(total,input,O[i],C[i],usd,origin,list,F[i],L[i],status,daily);
      add(named(byModel,model),input,O[i],C[i],usd,origin,list,F[i],L[i],status,daily);
      add(named(bySource,h.sources[src]),input,O[i],C[i],usd,origin,list,F[i],L[i],status,daily);
      add(botGroups[d],input,O[i],C[i],usd,origin,list,F[i],L[i],status,daily);
      if(!daily)hours[Math.floor((T[i]-start)/3600)%24]+=tokens;
      days[Math.floor((T[i]-start)/DAY)]+=tokens;
    }
    if(unassigned.n)byBot.set('',unassigned);
  }
  const models=ranked(byModel),sources=ranked(bySource),bots=ranked(byBot);
  for(const g of [total,...models,...sources,...bots]){
    if(g.only)g.onlySessions=g.onlySessions?.size||0;
    g.usd/=PRICE_UNIT;g.sweList/=PRICE_UNIT;g.sweUsd/=PRICE_UNIT;
    g.speedText=speedText(g.speed);g.speedHint=speedHint(g.speed);
  }
  const {begin=0,at=0,warnings=[]}=data?.header??{};
  return {total,models,sources,bots,hours,days,...(total.only?{onlyHours,onlyDays}:{}),begin,at,warnings,sweMode,uncovered:start>at||stop<=begin};
}
function compact(n){
  const scale=n>=1e9?1e9:n>=1e6?1e6:n>=1e3?1e3:1;
  return String(+(n/scale).toFixed(2))+({1:'',1000:'K',1000000:'M',1000000000:'B'})[scale];
}
export function statusItem(summary,mode){
  const {at,busy,error,total:g,uncovered,interval}=summary;
  if(summary.access&&!summary.access.selected.length)return {id:'today',text:'选择用量来源',visible:mode!=='off',tone:'neutral',tooltip:'在 Token Atlas 侧栏选择允许读取的工具'};
  const only=g.only>0&&g.only===g.n;
  const volume=only?'—':compact(g.tokens)+(g.only?'+':'');
  const token=volume+' Token';
  const fee=only?'—':!g.priced&&g.n?'未计价':(g.usd>0&&g.usd<0.01?'<$0.01':'$'+g.usd.toFixed(2))+(g.n>g.priced?'+':'');
  let text=only?compact(g.n)+' 次请求':mode==='tokens'?token:mode==='cost'?fee:volume+' · '+fee;
  if(!at||uncovered)text=busy?'用量更新中':error?'用量读取失败':'今日待更新';
  else if(error||summary.warnings.length)text='! '+text;
  const tooltip=['Token Atlas · 今天（北京时间）',uncovered?'暂无今日快照':token+' · '+g.n.toLocaleString('en-US')+' 次请求 · 预估 '+fee,
      g.only?'含 '+g.only.toLocaleString('en-US')+' 条 Cursor 请求，缺少 Token、费用和计时。':'',
      at&&!uncovered&&g.n&&!only?'输出速度 '+(g.speedText&&g.speedText!=='—'?g.speedText+' Token/s':'—')+' · '+g.speedHint:'',
      g.swe?'SWE-2.1 · '+SWE_MODES[summary.sweMode]+' · Pro / Max / Teams 本地可免额外费用':'',
      !only&&g.n>g.priced?(g.n-g.priced)+' 次未计价':'',at?'快照 '+clock(at):'',busy?'正在更新…':interval?'每 '+interval+' 分钟刷新':'手动刷新',
      error,...summary.warnings,'点击查看侧栏'].filter(Boolean).join('\n');
  return {id:'today',text,visible:mode!=='off',tone:error||summary.warnings.length?'warning':'neutral',tooltip};
}
