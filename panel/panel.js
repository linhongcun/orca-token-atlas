import {providerName,providerMark} from '../editor/providers.js';

const $ = id => document.getElementById(id);
const text = (id, value) => { $(id).textContent = value };
const root = document.documentElement;
const systemDark = matchMedia('(prefers-color-scheme: dark)');
const hostClass = () => root.classList.contains('dark') ? 'dark' : root.classList.contains('light') ? 'light' : '';
let appearance = 'auto', hostTheme = hostClass();

// Keep the last Orca scheme while a manual appearance is active, so returning
// to auto applies it immediately, even if the snapshot has not changed.
function applyTheme(choice) {
  if (choice === 'auto' || choice === 'light' || choice === 'dark') appearance = choice;
  const auto = hostTheme || (systemDark.matches ? 'dark' : 'light');
  const scheme = appearance === 'auto' ? auto : appearance;
  if (root.dataset.appearance !== appearance) root.dataset.appearance = appearance;
  if (root.dataset.theme !== scheme) root.dataset.theme = scheme;
}
applyTheme();
orca.on?.('theme', ({colorScheme}) => {
  hostTheme = colorScheme === 'dark' || colorScheme === 'light' ? colorScheme : hostClass();
  applyTheme();
});
new MutationObserver(() => {
  hostTheme = hostClass();
  applyTheme();
}).observe(root, {attributes:true, attributeFilter:['class']});
systemDark.addEventListener('change', () => applyTheme());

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
for (let k=0; k<14; k++) {
  $('waves').append(svg('path',{
    d: `M0 ${48+k*1.6} C86 ${14+k*4} 122 ${92-k*2} 206 ${58-k*.7} S310 ${80+k} 400 ${4+k*2.6}`,
    stroke: k<7?'var(--wave-a)':'var(--wave-b)',fill:'none','stroke-width':'.75'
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
const onlyRequests=g=>g.only>0 && g.only===g.n;
const tokenText=(g,full=false)=>onlyRequests(g)?'—':(full?format.format(g.tokens):short(g.tokens))+(g.only?'+':'');
const cursorNote=g=>'Cursor '+format.format(g.only)+' 条请求'+(g.onlySessions?' · '+format.format(g.onlySessions)+' 个会话':'');
function estimate(g) {
  if (!g.n || onlyRequests(g)) return '—';
  if (!g.priced) return '未计价';
  const v = g.usd;
  return (v>=10000 ? '$'+short(v) : amount(v)) + (g.priced<g.n?'+':'');
}
function coverage(g) {
  const missing = g.n - g.priced;
  if (!g.n) return '此时段没有请求';
  if (onlyRequests(g)) return cursorNote(g);
  if (missing) return format.format(missing)+' 次未计价'+(g.priced?'，仅含已计价费用':'');
  return '全部请求已计价'+(g.manual?' · 自定义 '+format.format(g.manual)+' 次':'');
}
const percent = (value,total) => total ? (value>0 && value<total/1000 ? '<0.1%' : (value/total*100).toFixed(1)+'%') : '—';
const hit = g => g.input ? (g.cache/g.input*100).toFixed(2)+'%' : '—';
const clock = ts => new Date((ts+28800)*1000).toISOString();
const dayStart = ts => Math.floor((ts+28800)/86400)*86400-28800;
const date = ts => clock(ts).slice(5,10).replace('-','/');
const hm = ts => clock(ts).slice(11,16);
const periods = {today:1,yesterday:1,'7d':7,'30d':30,'365d':365};
const palette = Array.from({length:10},(_,i)=>'var(--series-'+i+')');

let range='today', kind='models', by='tokens', snapshot, snapshotDay, signature, generation=0;
let working=false, fetching=false, opening=false, offline=false, requestingHistory=false;
let chart = null;
function boundaries(now) {
  const end=dayStart(now)+(range==='yesterday'?0:86400);
  return [end-periods[range]*86400,end];
}
const needsHistory = s => range==='365d' && !s?.historyReady;
const historyPending = s => range==='365d' && (requestingHistory || (!offline && s?.historyPending));
function refreshControls() {
  const busy=working || historyPending(snapshot) || (!offline && snapshot?.busy);
  $('refresh').disabled=Boolean(busy||snapshot?.access&&!snapshot.access.selected.length);
  $('refresh').setAttribute('aria-busy', String(Boolean(busy)));
  $('open').disabled=opening;
}
function status(s,now) {
  const [start,end]=boundaries(now);
  const stale=s.at && (s.interval ? now-s.at > Math.max(120,s.interval*60+100) : now-s.at>3600);
  const notices = [];
  const failed=offline || Boolean(s.error);
  const missing=needsHistory(s);
  const busy=historyPending(s) || (!offline && (s.busy || working));
  if(offline) notices.push('暂时无法连接采集程序。请重试刷新，或检查插件是否已启用。');
  else if(s.error) notices.push(s.error);
  if(!missing && s.at && !s.uncovered && start<s.begin) notices.push('当前快照从 '+date(s.begin)+' 开始，仅显示已采集的部分。');
  if(!missing && s.at && !s.uncovered && dayStart(s.at)+86400<end) notices.push('所选日期尚未全部采集。');
  if(!missing&&s.total?.daily)notices.push('含 CC Switch 日汇总 '+format.format(s.total.daily)+' 次，不含具体时刻、会话、Bot 或速度。');
  if(!missing&&s.total?.only)notices.push((onlyRequests(s.total)?'Cursor 仅记录用户请求':'含 '+cursorNote(s.total))+'，缺少 Token、费用和计时。');
  for(const warning of s.warnings||[]) if(warning) notices.push(warning);
  const time = !missing && s.at && (dayStart(now)===dayStart(s.at)?'':date(s.at)+' ')+hm(s.at);
  const progress = s.scanDays===365?'核对近一年':s.scanDays===30?'核对 30 天':s.scanDays===1?'更新今天':'刷新中';
  const label = busy?progress:failed?'更新异常':missing?'等待采集':stale?'旧快照':s.at?'已更新':'等待采集';
  const span=s.historyDays===365?'近一年':'近 30 天';
  $('refresh').title=missing?'读取近一年':range==='yesterday'?'刷新'+span:'刷新今天 · 按住 Shift 点击可重读'+span;
  text('update',label + (time?' '+time:''));
  $('update').title=time?'快照截至北京时间 '+date(s.at)+' '+hm(s.at):'还没有快照';
  $('update').dataset.tone=failed?'warn':busy?'wait':missing?'':stale?'warn':s.at?'ok':'';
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
  text('tokens',tokenText(g));
  $('tokens').title=onlyRequests(g)?'暂无 Token 数据':tokenText(g,true)+' Token'+(g.only?'，不含 Cursor':'');
  text('cost',money);
  $('cost').style.setProperty('--value-fit',Math.min(19.7,160/money.length)+'cqw');
  $('cost').title=g.priced?exact(g.usd)+' · '+coverage(g):coverage(g);
  const requests=format.format(g.n);
  text('requests',requests);
  $('requests').style.setProperty('--value-fit',Math.min(19.7,160/requests.length)+'cqw');
  text('cache',hit(g));
  $('speed').replaceChildren(el('b','',g.speedText || '—'));
  if(g.speedText && g.speedText!=='—')$('speed').append(' Token/s');
  text('speedSamples',g.speedHint || '暂无有效计时');
  const missing=g.n>g.priced;
  const badge=svg('svg',{viewBox:'0 0 20 20','aria-hidden':'true'});
  badge.append(svg('circle',{cx:10,cy:10,r:8}),svg('path',{d:missing||!g.n?'M10 6v5M10 14h.01':'M6 10l3 3 5-6'}));
  $('coverage').replaceChildren(badge,document.createTextNode(coverage(g)));
  $('coverage').dataset.tone=missing?'warn':'';
  $('coverage').title=onlyRequests(g)?'仅统计 Cursor 用户请求，无法估算费用。':'已计价 '+format.format(g.priced)+' / '+format.format(g.n)+' 次，实际扣费以账单为准。';
  $('valuation').hidden=!g.swe;
  if(g.swe) {
    text('sweBasis','SWE-2.1 · '+sweBasis());
    text('sweAmount','计入 '+amount(g.sweUsd));
    text('sweNote',sweNote(g));
  }
}
// Keep the actual first and last dates: a rolling year can cover 13 calendar months.
function monthBuckets(start,days) {
  const months=[];
  for (const [i,value] of days.entries()) {
    const ts=start+i*86400;
    const key=clock(ts).slice(0,7);
    if(months.at(-1)?.key!==key)months.push({key,start:ts,total:0});
    const month=months.at(-1);
    month.end=ts+86400;
    month.total+=value;
  }
  return months;
}
const fullDate = ts => clock(ts).slice(0,10).replaceAll('-','/');
function intervalLabel(i) {
  if (chart.months) return chart.months[i].key.replace('-','/');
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
  const missing=chart.unknown[i]?(chart.months?'无记录':'未采集'):'';
  const partial=!chart.requests && chart.only?.[i];
  const value=partial?(v?short(v)+'+':'—'):short(v);
  text('point',prefix+time+' · '+(missing||value)+(partial?' · Cursor '+format.format(partial)+' 次':''));
  plot.setAttribute('aria-valuenow',i);
  const month=chart.months?.[i];
  const period=month?fullDate(month.start)+' – '+fullDate(month.end-86400):time;
  const full=period+' · '+(missing||(chart.requests?format.format(v)+' 次请求':
    (partial&&!v?'—':format.format(v))+' Token'+(partial?'，另有 '+format.format(partial)+' 条 Cursor 请求无 Token 数据':'')));
  plot.setAttribute('aria-valuetext',full);
  $('point').title=full;
}
function trend(s,now) {
  const hourly=periods[range]===1&&!s.total.daily;
  const [start,end]=boundaries(now);
  const months=range==='365d'?monthBuckets(start,s.days):null;
  const requests=onlyRequests(s.total);
  const only=!s.total.only?null:months?monthBuckets(start,s.onlyDays).map(m=>m.total):hourly?s.onlyHours:s.onlyDays;
  const values=requests?only:months?months.map(m=>m.total):hourly?s.hours:s.days;
  const step=hourly?3600:86400;
  const max=Math.max(0,...values);
  const unknown=months?months.map(m=>m.end<=(s.earliest||s.begin)):
    values.map((v,i)=>start+i*step>s.at || start+(i+1)*step<=s.begin);
  const peak=Math.max(0,max?values.indexOf(max):unknown.indexOf(false));
  chart={hourly,values,start,unknown,peak,index:peak,months,requests,only};
  const plot=$('plot');
  text('trend-title',requests?'请求趋势':'Token 趋势');
  plot.setAttribute('aria-label','用左右方向键查看各时段'+(requests?'请求数':' Token'));
  $('trendPeriod').hidden=!months;
  if(months)text('trendPeriod',fullDate(start)+' – '+fullDate(end-86400)+' · 按月汇总');
  $('earliest').hidden=!months || !s.earliest || dayStart(s.earliest)<=start;
  if(!$('earliest').hidden)text('earliest','本次最早记录 '+fullDate(s.earliest)+'，此前无记录。');
  plot.classList.toggle('months',!!months);
  $('axis').classList.toggle('months',!!months);
  plot.dataset.count=values.length;
  plot.setAttribute('aria-valuemax',values.length-1);
  plot.replaceChildren(...values.map((v,i)=>{
    const bar=el('i',unknown[i]?'future':!v?'zero':'');
    bar.style.height=v?'max(3px,'+v/max*100+'%)':'2px';
    return bar;
  }));
  const ticks=values.length===1?[0]:hourly?[0,6,12,18,23]:values.length===7?[0,2,4,6]:[0,10,20,values.length-1];
  $('axis').replaceChildren(...(months?months.map(m=>el('span','',m.key.slice(5))):
    ticks.map(i=>el('span','',hourly?intervalLabel(i).slice(0,2):intervalLabel(i)))));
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
function row(g,total,tint,metric) {
  const details=el('details');
  details.dataset.key=g.id??g.name;
  const summary=el('summary');
  const line=el('span','line');
  const name=el('b','',g.name);
  const speed='输出速度 '+(g.speedText && g.speedText!=='—'?g.speedText+' Token/s':'—');
  name.title=g.n?[g.name,speed,g.speedHint].filter(Boolean).join('\n'):g.name;
  const price=el('span','money'+(!g.priced?' missing':''),estimate(g));
  const chevron=svg('svg',{class:'chev',viewBox:'0 0 16 16','aria-hidden':'true'});
  chevron.append(svg('path',{d:'M2 5l6 6 6-6'}));
  const provider=kind==='models'?providerName(g.name):'';
  if(provider)line.insertAdjacentHTML('afterbegin',providerMark(g.name));
  line.append(name,price,chevron);
  const track=el('span','track'),progress=el('i');
  const value=g[metric],all=total[metric];
  const width=value && all ? Math.max(.65,Math.min(100,value/all*100)):0;
  progress.style.width=width+'%';
  progress.style.setProperty('--tint',tint);
  track.append(progress);
  const unknown=(metric==='usd'&&!g.priced)||(metric==='tokens'&&onlyRequests(g));
  const pct=unknown?'—':percent(value,all);
  const meta=el('span','meta');
  meta.append(el('span','',tokenText(g)+' Token · '+format.format(g.n)+' 次'),el('span','',pct));
  meta.title=metric==='n'?'占全部请求的比例':metric==='usd'?'占已计价费用的比例':'占已知 Token 总量的比例';
  summary.append(line,track,meta);
  const note=el('div','row-details');
  note.append(el('b','',g.name+(provider?' · '+provider:'')));
  if(g.id==='')note.append(el('p','','包含非 Bot 调用和缺少可靠 Bot 关联的请求，均计入总量。'));
  if(g.only)note.append(el('p','',cursorNote(g)+'，缺少 Token、费用和计时。'));
  if(!g.n)note.append(el('p','','所选时段没有归属到此 Bot 的请求。'));
  else if(!onlyRequests(g))note.append(el('p','',tokenText(g,true)+' Token · 缓存命中 '+hit(g)),
    el('p','',[speed,g.speedHint].filter(Boolean).join(' · ')),
    el('p','',g.priced?'已计价 '+format.format(g.priced)+' 次 · '+exact(g.usd):'暂无可用价格'));
  if(g.standard)note.append(el('p','',format.format(g.standard)+' 次按内置价估算'));
  if(g.manual)note.append(el('p','',format.format(g.manual)+' 次按自定义单价估算'));
  if(g.swe)note.append(
    el('p','','SWE-2.1 · '+sweBasis()+' '+amount(g.sweUsd)+' · '+format.format(g.swe)+' 次'),
    el('p','',sweNote(g)),
    el('p','','标准价按百万 Token 计算，新输入 $2、输出 $10、缓存读取 $0.20。')
  );
  if(!onlyRequests(g)&&g.priced<g.n)note.append(el('p','',format.format(g.n-g.priced)+' 次未计价'));
  details.append(summary,note);
  return details;
}
function botScope(order,metric) {
  const box=$('botScope');
  box.hidden=kind!=='bots';
  if(box.hidden)return;
  const bots=order.filter(g=>g.id);
  if(!bots.length){
    box.removeAttribute('title');
    box.textContent='当前快照没有 Orca Bot 信息。可刷新后再查看。';
    return;
  }
  const assigned={n:0,priced:0,tokens:0,usd:0};
  let active=0;
  for(const g of bots){
    if(g.n)active++;
    for(const k of ['n','priced','tokens','usd'])assigned[k]+=g[k];
  }
  const money=metric==='usd';
  const value=metric==='n'?format.format(assigned.n)+' 次请求':money?estimate(assigned):short(assigned.tokens)+' Token';
  const ratio=money&&!assigned.priced?'—':percent(assigned[metric],snapshot.total[metric]);
  box.replaceChildren(el('span','',active+' / '+bots.length+' 个 Bot 有请求'),
    el('b','',value+(ratio==='—'?'':' · '+ratio)));
  box.title=metric==='n'?'占比按全部请求计算。':'已归属 '+format.format(assigned.tokens)+' Token，'+(money?'占比按已计价费用计算。':'占比按已知用量计算。');
}
function ranking(keep=false) {
  const rows=$('rows');
  const expanded=keep?new Set([...rows.querySelectorAll('details[open]')].map(n=>n.dataset.key)):new Set();
  const order=(snapshot[kind]||[]).slice().sort((a,b)=>b.tokens-a.tokens || b.n-a.n);
  const only=onlyRequests(snapshot.total);
  const metric=only?'n':by==='n'&&!snapshot.total.only?'tokens':by;
  for(const button of document.querySelectorAll('[data-by]')){
    button.hidden=button.dataset.by==='n'?!snapshot.total.only:only;
    button.setAttribute('aria-pressed',String(button.dataset.by===metric));
  }
  botScope(order,metric);
  if(!order.length){rows.replaceChildren(el('p','placeholder','此时段没有请求'));return}
  const tints=new Map(order.map((g,i)=>[g,palette[i%palette.length]]));
  if(metric==='n')order.sort((a,b)=>b.n-a.n);
  if(metric==='usd')order.sort((a,b)=>b.usd-a.usd || Number(Boolean(b.priced))-Number(Boolean(a.priced)));
  // Keep the non-Bot remainder separate, even when it dominates the total.
  if(kind==='bots')order.sort((a,b)=>Number(!a.id)-Number(!b.id));
  rows.replaceChildren(...order.map(g=>{
    const item=row(g,snapshot.total,g.id===''?'var(--series-5)':tints.get(g),metric);
    item.open=expanded.has(item.dataset.key);
    return item;
  }));
}
function updateReaders(){
  const count=$('readerList').querySelectorAll('input:checked').length;
  $('toggleAll').textContent=count===snapshot.access.readers.length?'取消全选':'全选';
  $('applyAccess').disabled=!count&&!snapshot.access.selected.length;
  text('applyAccess',count?'允许读取 '+count+' 个来源':snapshot.access.selected.length?'停止读取':'开始统计');
}
function readerSettings(access){
  const box=$('access');
  box.hidden=!access;
  const key=JSON.stringify(access||null);
  if(box.dataset.key===key)return;
  box.dataset.key=key;
  if(!access)return;
  box.open=!access.selected.length;
  text('accessCount',access.selected.length?'已选 '+access.selected.length+' 个':'尚未授权');
  $('readerList').replaceChildren(...access.readers.map(r=>{
    const label=el('label'),field=el('input'),name=el('span');
    field.type='checkbox';field.value=r.id;field.checked=access.selected.includes(r.id);
    name.append(el('b','',r.name),el('small','',r.detail));
    label.append(field,name);return label;
  }));
  updateReaders();
}
$('readerList').addEventListener('change',updateReaders);
$('toggleAll').addEventListener('click',()=>{
  const list=[...$('readerList').querySelectorAll('input')],select=list.some(x=>!x.checked);
  for(const item of list)item.checked=select;
  updateReaders();
});
$('readerForm').addEventListener('submit',async e=>{
  e.preventDefault();
  const ids=Array.from($('readerList').querySelectorAll('input:checked'),item=>item.value);
  $('applyAccess').disabled=true;
  $('actionError').hidden=true;
  try{
    if(!(await orca.plugin.request('access',{ids})).ok)throw Error();
    $('access').open=!ids.length;
    await load();
  }catch{
    text('actionError','无法保存选择，请重试。');$('actionError').hidden=false;
  }finally{if(snapshot?.access)updateReaders()}
});
function show(s) {
  applyTheme(s.appearance);
  const now=Math.floor(Date.now()/1000);
  snapshotDay=dayStart(now);
  snapshot=s;
  status(s,now);
  readerSettings(s.access);
  const locked=s.access&&!s.access.selected.length;
  document.querySelector('.period').hidden=!!locked;
  if(locked){
    signature=null;chart=null;$('waiting').hidden=true;$('content').hidden=true;
    text('update','等待选择用量来源');text('interval','');return;
  }
  // A 30-day snapshot can still be used in other tabs while history is loading.
  const empty=needsHistory(s) || !s.at || s.uncovered;
  $('waiting').hidden=!empty;
  $('content').hidden=empty;
  if(empty) {
    signature=null;
    chart=null;
    if(needsHistory(s)){
      const pending=historyPending(s);
      const failed=s.error || offline || !$('actionError').hidden;
      const label=pending?'正在读取近一年用量':failed?'近一年用量读取失败':'近一年用量尚未载入';
      const hint=pending?'首次读取可能需要一些时间，可以先查看其他时段。':'按北京时间读取含今天的近 365 天记录。';
      $('waiting').replaceChildren(el('b','',label),el('span','',hint));
      if(!pending){
        const retry=el('button','',failed?'重试':'读取近一年');
        retry.addEventListener('click',()=>act('history'));
        $('waiting').append(retry);
      }
      return;
    }
    const label=s.at?'此时段尚未采集':s.busy?'正在汇总本地记录':'没有可用快照';
    const hint=s.busy?'完成后会自动显示用量。':'请点击右上角的刷新按钮。';
    $('waiting').replaceChildren(el('b','',label),el('span','',hint));
    return;
  }
  const key=JSON.stringify([range,dayStart(now),s.at,s.earliest,s.sweMode,s.total,s.models,s.sources,s.bots,s.hours,s.days,s.onlyHours,s.onlyDays]);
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
  generation++;
  fetching=false;
  range=next;
  snapshot=null;
  signature=null;
  chart=null;
  $('content').hidden=true;
  $('waiting').hidden=false;
  $('notices').hidden=true;
  $('actionError').hidden=true;
  $('waiting').replaceChildren(el('b','','正在读取用量…'));
  if(range==='365d')act('history');
  else load();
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
  const history=action==='history';
  if(history && requestingHistory)return;
  const error=$('actionError');
  error.hidden=true;
  if(action==='open')opening=true;
  else if(history){
    requestingHistory=true;
    show(snapshot??{at:0});
  }
  else working=true;
  refreshControls();
  try{
    const options=action==='refresh'?{full:force||range==='yesterday',force}:{};
    if(force && range==='365d')options.days=365;
    const result=await orca.plugin.request(action,options,{timeoutMs:30000});
    if(history && range!=='365d')return;
    if(!result.ok)text('actionError',result.error || '操作未完成，请稍后重试。');
    error.hidden=result.ok;
  }catch{
    if(history && range!=='365d')return;
    text('actionError',action==='open'?'无法打开完整看板，请稍后重试。':'刷新未完成，请稍后重试。');
    error.hidden=false;
  }finally{
    if(action==='open')opening=false;
    else if(history){
      requestingHistory=false;
      if(range==='365d')load();
    }
    else {working=false;load()}
    refreshControls();
  }
}
$('open').addEventListener('click',()=>act('open'));
$('refresh').addEventListener('click',ev=>needsHistory(snapshot)?act('history'):act('refresh',ev.shiftKey));
orca.plugin.on('changed',event=>{
  applyTheme(event?.appearance);
  if(!event?.appearanceOnly)return load();
});
load();
setInterval(()=>{if(!fetching)load()},20000);
