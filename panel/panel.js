const $ = id => document.getElementById(id);
const text = (id, value) => { $(id).textContent = value };
const el = (tag, cls, value) => {
  const element = document.createElement(tag);
  if (cls) element.className = cls;
  if (value !== undefined) element.textContent = value;
  return element;
};
const svg = (tag, attrs) => {
  const shape = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(attrs)) shape.setAttribute(key, value);
  return shape;
};
for (let k=0; k<16; k++) {
  $('waves').append(svg('path',{
    d: 'M0 '+(55+k)+' Q70 '+(42+k)+' 148 '+(54+k)+' T305 '+(47+k)+' Q355 '+(53-k*1.4)+' 400 '+(1+k*1.65),
    stroke: k<8?'#a293ff':'#7fbaff', opacity:'.23',fill:'none','stroke-width':'.7'
  }));
}

const format = new Intl.NumberFormat('en-US');
const dollars = new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'});
const exact = n => '$'+n.toFixed(8).replace(/(\.\d{6})00$/, '$1');
const amount = n => n>0 && n<.01 ? exact(n).replace(/0+$/, '') : dollars.format(n);
function short(n) {
  if(n<1000) return String(n);
  const scale = Math.min(4, Math.floor(Math.log10(n)/3));
  const value = +(n / 1000**scale).toFixed(2);
  return value >= 1000 && scale<4 ? '1'+' KMBT'[scale+1] : value+' KMBT'[scale];
}
function estimate(g) {
  if (!g.n) return '—';
  if (!g.priced) return '未计价';
  const v = g.usd;
  return (v>=10000 ? '$'+short(v) : amount(v)) + (g.priced<g.n?'+':'');
}
function coverage(g) {
  const missing = g.n - g.priced;
  if (!g.n) return '此时段没有请求';
  if (missing) return format.format(missing)+' 次未计价'+(g.priced?'，仅含已计价费用':'');
  return '全部请求已计价'+(g.manual?' · 自定义 '+format.format(g.manual)+' 次':'');
}
const percent = (value,total) => total ? (value>0 && value<total/1000 ? '<0.1%' : (value/total*100).toFixed(1)+'%') : '—';
const hit = g => g.input ? (g.cache/g.input*100).toFixed(2)+'%' : '—';
const clock = ts => new Date((ts+28800)*1000).toISOString();
const dayStart = ts => Math.floor((ts+28800)/86400)*86400-28800;
const date = ts => clock(ts).slice(5,10).replace('-','/');
const hm = ts => clock(ts).slice(11,16);
const periods = {today:1,yesterday:1,'7d':7,'30d':30};
const palette = ['#806cf1','#28bca6','#5c9bf0','#eea24f','#df719b','#8b98bc','#5bbbd6','#b0ba61'];

let range='today', kind='models', by='tokens', snapshot, snapshotDay, signature, generation=0;
let working=false, fetching=false, opening=false, offline=false;
let chart = null;
function boundaries(now) {
  const end=dayStart(now)+(range==='yesterday'?0:86400);
  return [end-periods[range]*86400,end];
}
function refreshControls() {
  const busy=working || (!offline && snapshot?.busy);
  $('refresh').disabled=Boolean(busy);
  $('refresh').setAttribute('aria-busy', String(Boolean(busy)));
  $('open').disabled=opening;
}
function status(s,now) {
  const [start,end]=boundaries(now);
  const stale=s.at && (s.interval ? now-s.at > Math.max(120,s.interval*60+100) : now-s.at>3600);
  const notices = [];
  const failed=offline || Boolean(s.error);
  const busy=!offline && (s.busy || working);
  if(offline) notices.push('暂时无法连接采集程序。请重试刷新，或检查插件是否已启用。');
  else if(s.error) notices.push(s.error);
  if(s.at && !s.uncovered && start<s.begin) notices.push('当前快照从 '+date(s.begin)+' 开始，仅显示已采集的部分。');
  if(s.at && !s.uncovered && dayStart(s.at)+86400<end) notices.push('所选日期尚未全部采集。');
  for(const warning of s.warnings||[]) if(warning) notices.push(warning);
  const time = s.at && (dayStart(now)===dayStart(s.at)?'':date(s.at)+' ')+hm(s.at);
  const label = busy?(s.scanDays===30?'核对 30 天':s.scanDays===1?'更新今天':'刷新中'):failed?'更新异常':stale?'旧快照':s.at?'已更新':'等待采集';
  $('refresh').title=range==='yesterday'?'刷新近 30 天':'刷新今天 · 按住 Shift 点击可重读近 30 天';
  text('update',label + (time?' '+time:''));
  $('update').title=s.at?'快照截至北京时间 '+date(s.at)+' '+hm(s.at):'还没有快照';
  $('update').dataset.tone=failed?'warn':busy?'wait':stale?'warn':s.at?'ok':'';
  text('interval',s.interval>0?'每 '+s.interval+' 分钟':s.interval===0?'手动刷新':'');
  $('notices').replaceChildren(...notices.map(n=>el('p','',n)));
  $('notices').hidden=!notices.length;
  refreshControls();
}
function sweBasis() {
  return ({included:'套餐内',trial:'试用套餐',enterprise:'企业 ACU'})[snapshot.sweMode] || '标准价折算';
}
function sweNote(g) {
  const standard='标准价折算 '+amount(g.sweList);
  if(snapshot.sweMode==='included')return 'Pro / Max / Teams 本地免费 · '+standard;
  if(snapshot.sweMode==='trial'||snapshot.sweMode==='enterprise')return '按请求日期估算 · '+standard;
  return 'Pro / Max / Teams 本地使用可免额外费用。';
}
function totals(g) {
  const money=estimate(g);
  text('tokens',short(g.tokens));
  $('tokens').title=format.format(g.tokens)+' Token';
  text('cost',money);
  $('cost').style.fontSize='min(28px,'+Math.min(19.7,172/money.length)+'cqw)';
  $('cost').title=g.priced?exact(g.usd)+' · '+coverage(g):coverage(g);
  text('requests',format.format(g.n));
  text('cache',hit(g));
  const missing=g.n>g.priced;
  const badge=svg('svg',{viewBox:'0 0 20 20','aria-hidden':'true'});
  badge.append(svg('circle',{cx:10,cy:10,r:8}),svg('path',{d:missing||!g.n?'M10 6v5M10 14h.01':'M6 10l3 3 5-6'}));
  $('coverage').replaceChildren(badge,document.createTextNode(coverage(g)));
  $('coverage').dataset.tone=missing?'warn':'';
  $('coverage').title='已计价 '+format.format(g.priced)+' / '+format.format(g.n)+' 次，实际扣费以账单为准。';
  $('valuation').hidden=!g.swe;
  if(g.swe) {
    text('sweBasis','SWE-2.1 · '+sweBasis());
    text('sweAmount','计入 '+amount(g.sweUsd));
    text('sweNote',sweNote(g));
  }
}
function intervalLabel(i) {
  if (chart.hourly) return String(i).padStart(2,'0')+':00';
  return date(chart.start+i*86400);
}
function point(i,defaultPoint=false) {
  const plot=$('plot');
  if(!chart || !plot.children[i])return;
  plot.children[chart.index]?.classList.remove('current');
  chart.index=i;
  plot.children[i].classList.add('current');
  const v=chart.values[i];
  const prefix=defaultPoint && v?'峰值 ':'';
  const time=intervalLabel(i);
  const label=chart.unknown[i]?'未采集':short(v);
  text('point',prefix+time+' · '+label);
  plot.setAttribute('aria-valuenow',i);
  const full=time+' · '+(chart.unknown[i]?'未采集':format.format(v)+' Token');
  plot.setAttribute('aria-valuetext',full);
  $('point').title=full;
}
function trend(s,now) {
  const hourly=periods[range]===1;
  const values=hourly?s.hours:s.days;
  const [start]=boundaries(now);
  const step=hourly?3600:86400;
  const max=Math.max(0,...values);
  const unknown=values.map((v,i)=>start+i*step>s.at || start+(i+1)*step<=s.begin);
  const peak=Math.max(0,max?values.indexOf(max):unknown.indexOf(false));
  chart={hourly,values,start,unknown,peak,index:peak};
  const plot=$('plot');
  plot.dataset.count=values.length;
  plot.setAttribute('aria-valuemax',values.length-1);
  plot.replaceChildren(...values.map((v,i)=>{
    const bar=el('i',unknown[i]?'future':!v?'zero':'');
    bar.style.height=v?'max(3px,'+v/max*100+'%)':'2px';
    return bar;
  }));
  const ticks=hourly?[0,6,12,18,23]:values.length===7?[0,2,4,6]:[0,10,20,values.length-1];
  $('axis').replaceChildren(...ticks.map(i=>el('span','',hourly?intervalLabel(i).slice(0,2):intervalLabel(i))));
  point(peak,true);
}
const plot=$('plot');
plot.addEventListener('pointermove',e=>{
  if(!chart)return;
  const rect=plot.getBoundingClientRect();
  const count=chart.values.length;
  point(Math.max(0,Math.min(count-1,Math.floor(count*(e.clientX-rect.left)/rect.width))));
});
for (const event of ['pointerleave','blur']) plot.addEventListener(event,()=>{if(chart)point(chart.peak,true)});
plot.addEventListener('keydown',e=>{
  if(!chart)return;
  const last=chart.values.length-1,i=chart.index;
  const next={ArrowLeft:i-1,ArrowDown:i-1,ArrowRight:i+1,ArrowUp:i+1,Home:0,End:last}[e.key];
  if(next===undefined)return;
  e.preventDefault();
  point(Math.max(0,Math.min(last,next)));
});
function row(g,total,tint) {
  const details=el('details');
  details.dataset.name=g.name;
  const summary=el('summary');
  const line=el('span','line');
  const name=el('b','',g.name);
  name.title=g.name;
  const price=el('span','money'+(!g.priced?' missing':''),estimate(g));
  const chevron=svg('svg',{class:'chev',viewBox:'0 0 16 16','aria-hidden':'true'});
  chevron.append(svg('path',{d:'M2 5l6 6 6-6'}));
  line.append(name,price,chevron);
  const track=el('span','track'),progress=el('i');
  const value=g[by],all=total[by];
  const width=value && all ? Math.max(.65,Math.min(100,value/all*100)):0;
  progress.style.width=width+'%';
  progress.style.setProperty('--tint',tint);
  track.append(progress);
  const pct=by==='usd' && !g.priced?'—':percent(value,all);
  const meta=el('span','meta');
  meta.append(el('span','',short(g.tokens)+' Token · '+format.format(g.n)+' 次'),el('span','',pct));
  meta.title=by==='usd'?'占已计价费用的比例':'占 Token 总量的比例';
  summary.append(line,track,meta);
  const note=el('div','row-details');
  note.append(el('b','',g.name),el('p','',format.format(g.tokens)+' Token · 缓存命中 '+hit(g)),
    el('p','',g.priced?'已计价 '+format.format(g.priced)+' 次 · '+exact(g.usd):'暂无可用价格'));
  if(g.manual)note.append(el('p','',format.format(g.manual)+' 次按自定义单价估算'));
  if(g.swe)note.append(
    el('p','','SWE-2.1 · '+sweBasis()+' '+amount(g.sweUsd)+' · '+format.format(g.swe)+' 次'),
    el('p','',sweNote(g)),
    el('p','','标准价按百万 Token 计算，新输入 $2、输出 $10、缓存读取 $0.20。')
  );
  if(g.priced<g.n)note.append(el('p','',format.format(g.n-g.priced)+' 次未计价'));
  details.append(summary,note);
  return details;
}
function ranking(keep=false) {
  const rows=$('rows');
  const expanded=keep?new Set([...rows.querySelectorAll('details[open]')].map(n=>n.dataset.name)):new Set();
  const order=snapshot[kind].slice().sort((a,b)=>b.tokens-a.tokens || b.n-a.n);
  if(!order.length){rows.replaceChildren(el('p','placeholder','此时段没有请求'));return}
  const tints=new Map(order.map((g,i)=>[g,palette[i%palette.length]]));
  if(by==='usd') order.sort((a,b)=>b.usd-a.usd || Number(Boolean(b.priced))-Number(Boolean(a.priced)));
  rows.replaceChildren(...order.map(g=>{
    const item=row(g,snapshot.total,tints.get(g));
    item.open=expanded.has(g.name);
    return item;
  }));
}
function show(s) {
  const now=Math.floor(Date.now()/1000);
  snapshotDay=dayStart(now);
  snapshot=s;
  status(s,now);
  const empty=!s.at || s.uncovered;
  $('waiting').hidden=!empty;
  $('content').hidden=empty;
  if(empty) {
    signature=null;
    chart=null;
    const label=s.at?'此时段尚未采集':s.busy?'正在汇总本地记录':'没有可用快照';
    const hint=s.busy?'完成后会自动显示用量。':'请点击右上角的刷新按钮。';
    $('waiting').replaceChildren(el('b','',label),el('span','',hint));
    return;
  }
  const key=JSON.stringify([range,dayStart(now),s.at,s.sweMode,s.total,s.models,s.sources,s.hours,s.days]);
  if(key===signature)return;
  totals(s.total);
  trend(s,now);
  ranking(signature!==null);
  signature=key;
}
async function load() {
  const id=++generation;
  fetching=true;
  try{
    const data=await orca.plugin.request('summary',{range},{timeoutMs:15000});
    if(id!==generation)return;
    offline=false;
    show(data);
  }catch{
    if(id!==generation)return;
    offline=true;
    // An old "today" total must not roll into the next day if the worker is offline.
    show(snapshot && snapshotDay===dayStart(Date.now()/1000) ? snapshot : {at:0,warnings:[]});
  }finally{
    if(id===generation)fetching=false;
  }
}
function choose(key,apply) {
  const nodes=document.querySelectorAll('[data-'+key+']');
  for(const button of nodes)button.addEventListener('click',()=>{
    if(button.getAttribute('aria-pressed')==='true')return;
    for(const other of nodes)other.setAttribute('aria-pressed',String(other===button));
    apply(button.dataset[key]);
  });
}
choose('range',next=>{
  range=next;
  snapshot=null;
  signature=null;
  chart=null;
  $('content').hidden=true;
  $('waiting').hidden=false;
  $('waiting').replaceChildren(el('b','','正在读取用量…'));
  load();
});
choose('kind',next=>{kind=next;ranking()});
choose('by',next=>{by=next;ranking(true)});
$('help').addEventListener('click',()=>{
  const info=$('settings');
  info.hidden=!info.hidden;
  $('help').setAttribute('aria-expanded',String(!info.hidden));
  if(!info.hidden)document.querySelector('main').scrollTop=0;
});
async function act(action,force=false) {
  const error=$('actionError');
  error.hidden=true;
  if(action==='open')opening=true;
  else working=true;
  refreshControls();
  try{
    const options=action==='refresh'?{full:force||range==='yesterday'}:{};
    const result=await orca.plugin.request(action,options,{timeoutMs:30000});
    if(!result.ok)text('actionError',result.error || '操作未完成，请稍后重试。');
    error.hidden=result.ok;
  }catch{
    text('actionError',action==='open'?'无法打开完整看板，请稍后重试。':'刷新未完成，请稍后重试。');
    error.hidden=false;
  }finally{
    if(action==='open')opening=false;
    else {working=false;load()}
    refreshControls();
  }
}
$('open').addEventListener('click',()=>act('open'));
$('refresh').addEventListener('click',ev=>act('refresh',ev.shiftKey));
orca.plugin.on('changed',()=>load());
load();
setInterval(()=>{if(!fetching)load()},20000);
