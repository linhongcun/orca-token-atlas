
import {decode,decodeBase64,watch,restoreHistory,dailyCount,requestOnly} from './bridge.js';
import {providerName,providerMark} from './providers.js';
import {appearanceController} from './appearance.js';
import {botIndex} from './bots.js';
import {trendTimeline,daySpan,calendarLayout,modelsInBin} from './trend.js';
import {addSpeed,speedStats,speedValue,speedText,speedBasis,speedHint} from './speed.js';
const $=s=>document.querySelector(s),$$=s=>Array.from(document.querySelectorAll(s)),esc=s=>String(s).replace(/[&<>"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[c]));
const modelLabel=name=>providerMark(name)+esc(name);
const entityLabel=(kind,name)=>kind==='model'?modelLabel(name):esc(name);
const paths={
 speed:'M3.2 18a10 10 0 1 1 17.6 0H3.2ZM12 14l5-6m-7 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0ZM5.8 10l1.6 1M12 5v2',
 bot:'M5 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2ZM12 7V3H9M8.5 12v3m7-3v3M1 12v4m22-4v4',
 coin:'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20M15 8.5c-.55-.7-1.65-1-3-1-3.8 0-4.1 4-.1 4.5 4.1.5 3.7 4.5.1 4.5-1.5 0-2.65-.45-3.4-1.35M12 5.7v12.6',
 upload:'M12 16V3L7 8M12 3l5 5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4',
 source:'M3 4h18v12H3zM8 20h8m-4-4v4',
 compare:'M4 20V9h3v11zm7 0V3h3v17zm7 0v-7h3v7z',
 search:'M10 3a7 7 0 1 0 0 14 7 7 0 1 0 0-14m5 12 6 6',
 dash:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
 users:'M15 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2 M9 3a4 4 0 1 0 0 8 4 4 0 1 0 0-8 M16 4a3.6 3.6 0 0 1 0 7 M21 21v-2a4 4 0 0 0-3-4',
 rows:'M8 5h13M8 12h13M8 19h13M3 5h.8M3 12h.8M3 19h.8',
 moon:'M20.98 13.04A9 9 0 0 1 11 3.05 9 9 0 1 0 20.98 13.04Z',
 sun:'M12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5',
 down:'m6 9 6 6 6-6',next:'m9 6 6 6-6 6',back:'m15 6-6 6 6 6',go:'M4 12h16m-6-6 6 6-6 6',
 calendar:'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM7 3v4M17 3v4M3 10h18',
 layers:'m12 3 10 5-10 5L2 8z M2 12l10 5 10-5 M2 16l10 5 10-5',
 filter:'M3 6h4m4 0h10M3 18h10m4 0h4M9 4a2 2 0 1 1 0 4 2 2 0 0 1 0-4M15 16a2 2 0 1 1 0 4 2 2 0 0 1 0-4',
 box:'m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10M7.5 4.5l9 5',
 download:'M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4',
 wave:'M2 12h5L10 3l4 18 3-9h5',
 cache:'M20 9a8.5 8.5 0 0 0-14.5-3L3 9m0-5v5h5m-4 6a8.5 8.5 0 0 0 14.5 3l2.5-3m0 5v-5h-5M9.5 12l1.6 1.6 3.4-3.4',
 clock:'M12 5a8.5 8.5 0 1 1 0 17 8.5 8.5 0 0 1 0-17M9 2h6M12 9v5l3 1m3-9 2-2',
 bars:'M5 20V10m7 10V4m7 16v-7',curve:'M2 17l6-7 5 4 8-10',
 info:'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20M12 11v5M12 7.5h.01',
 lock:'M6 10h12a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2zM8 10V7a4 4 0 1 1 8 0v3m-4 4v3',
 user:'M19 21v-1a6 6 0 0 0-6-6h-2a6 6 0 0 0-6 6v1 M12 3a4 4 0 1 0 0 8 4 4 0 1 0 0-8',
 laptop:'M5 5h14a1 1 0 0 1 1 1v10H4V6a1 1 0 0 1 1-1M2 19h20',
 close:'M6 6l12 12M18 6 6 18',check:'m4 12 5 5L20 6',sort:'M8 4v16m-4-4 4 4 4-4M16 20V4m-4 4 4-4 4 4',asc:'M12 20V4m-6 6 6-6 6 6',desc:'M12 4v16m-6-6 6 6 6-6'
};
function icon(k,cls=''){return '<svg aria-hidden="true" class="icon '+cls+'" viewBox="0 0 24 24"><path d="'+paths[k]+'"/></svg>'}
const fmt=new Intl.NumberFormat('en-US'), full=n=>fmt.format(n),pad=n=>String(n).padStart(2,'0'),day=86400,hr=3600,offset=8*hr;
function parts(n,prec=2){let a=Math.abs(n),u=a>=1e12?4:a>=1e9?3:a>=1e6?2:a>=1000?1:0;let v=+(n/1000**u).toFixed(u?prec:0);if(v>=1000&&u<4){u++;v=1}return [String(v),['','K','M','B','T'][u]]}
const short=(n,p=2)=>parts(n,p).join(''),pct=(x,n,p=1)=>n?(x>0&&x/n*100<10**(-p)?'<'+10**(-p)+'%':(100*x/n).toFixed(p)+'%'):'—';
const elapsed=n=>!n?'—':n<1000?full(Math.round(n))+' ms':(n/1000).toFixed(2)+' s';
const iso=t=>new Date((t+offset)*1000).toISOString(),date=t=>iso(t).slice(0,10),md=t=>iso(t).slice(5,10).replace('-','/'),hm=t=>iso(t).slice(11,16),stamp=t=>md(t)+' '+iso(t).slice(11,19);
const colors=Array.from({length:10},(_,i)=>'var(--series-'+i+')');
const NAV=[['dash','用量概览'],['layers','来源分析'],['rows','请求明细'],['box','模型对比'],['bot','Bot 用量']];
const BOT_VIEW=4;
const labels={model:'模型',agent:'Agent',source:'来源',route:'记录方式',bot:'Bot'};
const fresh=()=>({view:0,preset:0,from:null,to:null,source:'all',model:'all',route:'all',bot:'all',metric:0,mode:0,sort:'time',dir:-1,page:0,status:'all',bucket:null,split:0,picks:{model:[],source:[],bot:[]},agSort:null,agDir:-1});
let H,N,T,D,I,O,C,W,F,L,S,requestTotal,dailyRows,models,modelColors,modelIDs,st=fresh(),R,tm,imported=false;
let agents,routes,agentIdx,sets,palette,sourceSets,bots;
const tok=i=>I[i]+O[i]+C[i]+W[i],dim=i=>H.dims[D[i]], dayNum=t=>Math.floor((t-H.begin)/day),asTime=d=>H.begin+d*day;
const modelName=s=>s==='all'?'全部模型':s==='multi'?st.picks.model.length+' 个模型':models[+s],sourceName=s=>s==='all'?'全部来源':sourceSets.get(s)?.name||H.sources[+s];
const active=flag=>flag?'on':'',dot=c=>'<i class="dot" style="--c:'+c+'"></i>';
import {catalog,lookupCard,tiersAt} from './rateCards.js';
import {PRICE_UNIT,isSweQuote,NO_PRICE,UNQUOTED,SWE_MODES,SWE_SOURCE,quoteRows,sweListCost,sweModeOrDefault} from './pricing.js';
const NA=NO_PRICE,usdScale=PRICE_UNIT,rateScale=1000000;
let P,baseP,origins,rateMap=new Map(),unquotedModels,sweMode='list';
const priceString=v=>(v/usdScale).toFixed(v%100?8:6);

const dollars=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',minimumFractionDigits:2,maximumFractionDigits:2});
const precisePrice=v=>v===NA?'未计价':'$'+priceString(v);
function axisUSD(micros){
 const v=micros/usdScale;
 return '$'+(v>=1000?short(v,2):String(v))
}
function dollarsFor(v,small=false){
 if(!v)return '$0.00';
 if(v<usdScale/100)return '$'+priceString(v).replace(/0+$/,'');
 if(small&&v>=usdScale*10000)return '$'+short(v/usdScale,2);
 return dollars.format(v/usdScale)
}
// Cursor user requests have no metering. Keep the counts and exclude
// them from per-call averages, even when another source uses the same model.
const unmetered=g=>g.only>0&&g.only===g.n;
const tokenLabel=(g,small=false)=>unmetered(g)?'—':(small?short(g.t):full(g.t))+(g.only?'+':'');
const tokenSummary=(g,small=false)=>unmetered(g)?'未记录 Token':tokenLabel(g,small)+' Token';
const perCall=g=>g.t/(g.n-g.only);
const missing=g=>g.n-g.priced;
const totalCost=(g,small=false)=>!g.n||unmetered(g)?'—':!g.priced?'未计价':dollarsFor(g.usd,small)+(missing(g)?'+':'');
const costSub=g=>unmetered(g)?'未记录费用':!g.n?'暂无记录':missing(g)?full(missing(g))+' 次未计价':g.swe?'SWE-2.1 · '+SWE_MODES[sweMode]:g.manual?full(g.manual)+' 次自定义估算':'全部请求已计价';
const costTip=g=>unmetered(g)?'Cursor 未记录 Token，无法估算费用':'已计价 '+full(g.priced)+' / '+full(g.n)+' 次｜'+(g.priced?'已计价小计 $'+(g.usd/usdScale).toFixed(6):'暂无可用价格')+(g.manual?'｜其中 '+full(g.manual)+' 次按自定义价格估算':'')+(g.swe?'｜SWE-2.1 · '+SWE_MODES[sweMode]+'，标准版可能已含在套餐中':'')+'｜按用量估算，实际扣费以账单为准';
const costMode=()=>st.metric===2;
const metrics=[['Token'],['请求数'],['费用']];
const metricText=(v,small=false)=>costMode()?dollarsFor(v,small):st.metric===1?full(v)+' 次请求':(small?short(v):full(v))+' Token';
const costCell=g=>'<td class="costCell" title="'+esc(costTip(g).replaceAll('｜',' · '))+'"><strong>'+totalCost(g)+'</strong>'+(g.priced&&missing(g)?'<small class="ratio">'+full(missing(g))+' 次未计价</small>':g.swe?'<small class="ratio">'+SWE_MODES[sweMode]+'</small>':g.manual?'<small class="ratio">含自定义估算</small>':costMode()&&g.priced?'<small class="ratio">'+pct(g.usd,R.a.usd)+'</small>':'')+'</td>';
function costKPI(a){
 const text=totalCost(a).length>12?totalCost(a,true):totalCost(a);
 return '<div class="kpi priceTile" data-symbol="coin" data-help="'+esc(costTip(a))+'"><button data-act="costs" title="查看费用明细和单价"><span class="label">'+icon('coin')+'预估费用 · USD '+icon('next')+'</span><span class="value '+(text.length>8?'widePrice':'')+'">'+text+'</span><span class="sub">'+costSub(a)+'</span></button></div>'
}
function costButton(){
 return '<button class="costButton" data-act="costs" title="费用明细和单价">'+icon('coin')+totalCost(R.a)+' '+icon('next')+'</button>'
}
function initPrices(){
 unquotedModels=new Set();
 for(let r=0;r<N;r++)if(baseP[r]===UNQUOTED&&!requestOnly(dim(r)))unquotedModels.add(dim(r)[1]);
 applyPrices()
}
function applyPrices(){
 const quote=quoteRows(H,[T,D,I,O,C,W,F,L,S,baseP],rateMap,sweMode);
 P=quote.values;origins=quote.origins;
}
async function savePrices(name,value,mode){
 if(savingRate)return;
 savingRate=true;
 try{
  if(live){
   const result=mode?await ask('sweMode',{mode}):await ask('rate',{name,value});
   if(!result?.ok)throw Error();
   rateMap=new Map(result.rates);rateRevision=result.revision;sweMode=sweModeOrDefault(result.sweMode);
  }else if(mode)sweMode=mode;else if(value===null)rateMap.delete(name);else rateMap.set(name,value);
  applyPrices();render();costs();
 }catch{costs();$('#modal .costNote').textContent='未能保存计价设置，请重试。'}
 finally{savingRate=false;if(syncPending&&!$('#modal').open)syncLive()}
}
function sweSummary(){
 if(!unquotedModels.has('SWE-2.1'))return '';
 const a=R.a;
 if(rateMap.has('SWE-2.1'))return '<div class="sweBox"><b>SWE-2.1 · 自定义单价</b><p>移除自定义单价后恢复'+SWE_MODES[sweMode]+'。</p></div>';
 const options=Object.entries(SWE_MODES).map(([key,label])=>'<option value="'+key+'" '+(key===sweMode?'selected':'')+'>'+label+'</option>').join('');
 const detail={
   list:'每百万 Token 按新输入 $2、输出 $10、缓存读取 $0.20 折算。',
   included:'本地标准版按 $0 额外费用计入，不分摊订阅费。',
   trial:'太平洋时间 2026/12/08 前含当日免费，次日起至 2027/01/30 按优惠价，之后按标准价。',
   enterprise:'太平洋时间 2027/01/30 前含当日按优惠价，之后按标准价。'
 }[sweMode];
 const promo=sweMode==='trial'||sweMode==='enterprise'?'优惠价每百万新输入 $0.50、输出 $2.50、缓存读取 $0.05。':'';
 const amount=a.swe?'<div class="sweAmt"><span>'+full(a.swe)+' 次 · '+SWE_MODES[sweMode]+'</span><b>'+dollarsFor(a.sweUsd)+'</b></div>':'';
 return '<section class="sweBox"><label>SWE-2.1<select id="sweMode" aria-label="SWE-2.1 计价方式">'+options+'</select></label>'+amount+
   (a.swe&&sweMode!=='list'?'<p>同等用量按标准价折算为 '+dollarsFor(a.sweList)+'。</p>':'')+
   '<p>'+detail+promo+'</p><p>Pro、Max、Teams 在 Devin 本地使用标准版可免额外费用。仅补算本地记录，云端与 Ultrafast 除外。</p></section>'
}
const rateColumns=['新输入','输出','缓存读取','缓存写入'];
const rateText=n=>n==null?'—':'$'+n;
function tierText(tiers,i){
 if(tiers.length===1)return '';
 if(!i)return '≤ '+full(tiers[1].min-1);
 const start=full(tiers[i].min);
 return tiers[i+1]?start+' – '+full(tiers[i+1].min-1):'≥ '+start
}
const cardNote=card=>[card.peak?'按峰时价折算':'',card.note].filter(Boolean).join(' · ');
function catalogRow(card){
 const tiers=tiersAt(card,H.at),note=cardNote(card);
 return '<section class="catalogModel">'+tiers.map(({rates},i)=>{
  const band=tierText(tiers,i);
  return '<div class="catalogLine"><div>'+(i?'':'<b>'+modelLabel(card.name)+'</b>')+
   (band?'<small>输入 '+band+'</small>':'')+'</div>'+
   rates.map((n,j)=>'<span aria-label="'+rateColumns[j]+' '+rateText(n)+'">'+rateText(n)+'</span>').join('')+'</div>'
 }).join('')+(note?'<p>'+esc(note)+'</p>':'')+'</section>'
}
function showCatalog(){
 dialogue('内置价表','<div class="catalogTools"><button class="textbtn" data-act="costs">'+icon('back')+'返回费用明细</button><span>美元 / 百万 Token</span></div>'+
  '<label class="menuSearch catalogSearch">'+icon('search')+'<input type="search" id="catalogQuery" placeholder="搜索模型、别名或厂商" aria-label="搜索内置价表" autocomplete="off"><span role="status"></span></label>'+
  '<div class="catalogList" tabindex="0" aria-label="模型标准单价"><div class="catalogLine catalogHead"><div>模型</div>'+rateColumns.map(c=>'<span>'+c+'</span>').join('')+'</div>'+
  catalog.map(catalogRow).join('')+'<p class="catalogEmpty" hidden>没有匹配的型号，请尝试其他名称。</p></div>'+
  '<p class="catalogNote">快照日期 '+date(H.at)+' · 输入含缓存，写入按短期价。— 表示无单独报价。未计自定义价或套餐减免。</p>')
 const search=$('#catalogQuery'),list=$('.catalogList'),items=$$('.catalogModel');
 const key=s=>s.toLowerCase().replace(/[\s_-]+/g,'');
 const keys=catalog.map(c=>[c.name,providerName(c.name),...c.aliases.filter(a=>!a.startsWith('claude-ocx-'))].map(key));
 search.oninput=()=>{
  const q=key(search.value.replace(/^claude-ocx-(native|xai)--/i,''));let count=0;
  items.forEach((el,i)=>{el.hidden=!keys[i].some(k=>k.includes(q));if(!el.hidden)count++});
  $('.catalogSearch [role=status]').textContent=full(count)+' 个型号';
  $('.catalogEmpty').hidden=!!count;list.scrollTop=0
 };
 search.oninput();
 if(matchMedia('(pointer:fine)').matches)search.focus({preventScroll:true})
}
function costs(){
 const activeModels=R.by.model.map((g,i)=>({g,i})).filter(k=>k.g.n).sort((a,b)=>b.g.usd-a.g.usd||b.g.n-a.g.n);
 const rows=activeModels.map(({g,i})=>{
   const setup=!unmetered(g)&&unquotedModels.has(models[i])?'<button class="rateEdit" data-rate="'+i+'">'+(rateMap.has(models[i])?'编辑单价':g.swe?'自定义单价':'设置单价')+'</button>':'';
   const origin=g.swe?' · '+SWE_MODES[sweMode]:g.manual?' · 自定义 '+full(g.manual)+' 次':g.standard?' · 内置价估算':'';
   return '<div class="costLine">'+dot(palette.model[i])+'<div><b>'+modelLabel(models[i])+'</b><small>'+(unmetered(g)?full(g.n)+' 条仅请求记录':full(g.priced)+' / '+full(g.n)+' 次已计价'+origin)+'</small></div><div><b>'+totalCost(g)+'</b>'+setup+'</div></div>'
 }).join('');
 const unlisted=models.map((m,i)=>unquotedModels.has(m)&&!R.by.model[i].n?'<button class="rateEdit" data-rate="'+i+'">'+modelLabel(m)+' '+icon('next')+'</button>':'').join('');
 const basis=imported?'CSV 中的逐次费用':H.native?'会话中可用的逐次费用':'Magpie 导出的逐次费用';
 dialogue('费用明细','<div class="infobox"><div class="billTop"><span>预估费用 · USD</span><b>'+totalCost(R.a)+'</b></div>'+full(R.a.priced)+' 次已计价 · '+full(missing(R.a))+' 次未计价'+(R.a.manual?' · 自定义 '+full(R.a.manual)+' 次':'')+'</div>'+
   '<button class="rateEdit catalogLink" data-act="catalog">'+icon('rows')+'查看内置价表 '+icon('next')+'</button>'+sweSummary()+
   '<div class="billRows">'+(rows||'<p>当前筛选下没有记录。</p>')+'</div><h3>统计口径</h3><p>Cursor 仅请求记录没有 Token，不套用单价。优先保留'+basis+'。缺价时先用自定义单价，再按所选方式折算 SWE-2.1。'+(H.native?'其他已知模型按内置 API 单价折算。按每次请求的输入量（含缓存）分档，日汇总使用基础档。缓存写入采用短期价，DeepSeek 按峰时价估算。':'')+'金额后的 + 表示仍有未计价请求。实际扣费以服务商账单为准。</p><p class="costNote">'+(live?'计价设置保存在 Orca 插件中，状态栏和侧栏同步更新。':'文件快照的计价设置只在当前标签页有效。')+'</p>'+(unlisted?'<details class="rateMore"><summary>其他可补价的模型</summary>'+unlisted+'</details>':''))
}

document.addEventListener('change',ev=>{
 if(ev.target.id!=='sweMode')return;
 const mode=sweModeOrDefault(ev.target.value);
 if(mode===sweMode)return;
 savePrices(null,null,mode)
});
function editPrice(i){
 const name=models[i],rates=rateMap.get(name),card=H.native&&lookupCard(name);
 const tiers=card?tiersAt(card,H.at):[];
 const hint=card?'<p>内置标准价（'+rateColumns.join(' / ')+'）<br>'+tiers.map(({rates},j)=>
  (tiers.length>1?'输入 '+tierText(tiers,j)+' · ':'')+rates.map(rateText).join(' / ')
 ).join('<br>')+(cardNote(card)?'<br>'+esc(cardNote(card)):'')+'</p>':'';
 const inputs=rateColumns.map((key,j)=>'<label>'+key+'<input type="number" name="r'+j+'" min="0" max="1000000" step="0.000001" inputmode="decimal" required placeholder="美元 / 百万 Token" value="'+(rates?rates[j]/rateScale:'')+'"></label>').join('');
 dialogue('自定义单价','<div class="infobox"><b>'+modelLabel(name)+'</b><br>美元 / 百万 Token</div>'+hint+'<form id="rates" data-index="'+i+'"><div class="rateInputs">'+inputs+'</div><p>仅用于此模型缺少价格的请求，适用于所有来源和日期。请按实际报价填写，免费项填 0。每条记录的费用四舍五入至 0.000001 美元。</p><p class="rateError" role="alert"></p><button class="ctrl main" type="submit">应用单价</button></form><div class="rateFoot"><button class="textbtn" data-act="costs">返回费用明细</button>'+(rates?'<button class="textbtn" data-unrate="'+i+'">移除自定义单价</button>':'')+'</div>')
}
document.addEventListener('submit',ev=>{
 const form=ev.target;if(form.id!=='rates')return;
 ev.preventDefault();
 const i=+form.dataset.index,rate=Array.from(form.querySelectorAll('input'),e=>Math.round(e.valueAsNumber*rateScale));
 if(!rate.every(n=>Number.isSafeInteger(n)&&n>=0&&n<=1e12))return;
 for(let r=0;r<N;r++)if(baseP[r]===UNQUOTED&&dim(r)[1]===models[i]&&
    Math.round((I[r]*rate[0]+O[r]*rate[1]+C[r]*rate[2]+W[r]*rate[3])/rateScale)>=(dailyCount(dim(r))?Number.MAX_SAFE_INTEGER/100:UNQUOTED)){
   $('.rateError').textContent='费用超出可记录范围，请检查每百万 Token 的美元单价。';return
 }
 savePrices(models[i],rate)
});

function prepare(){
 initPrices();
 // Snapshot dimensions are derived from the actual rows. A source is one observed client or account.
 if(!H.agents||H.agents.length!==H.sources.length)H.agents=H.sources.slice();
 agents=Array.from(new Set(H.agents));
 agentIdx=H.agents.map(a=>agents.indexOf(a));
 routes=Array.from(new Set(H.dims.map(d=>d[4])));
 bots=botIndex(H);
 const botTotals=bots.names.map(()=>0);
 requestTotal=N;dailyRows=[];
 const pool=new Map(),sums=H.sources.map(()=>0),agentTotals=agents.map(()=>0);
 for(let i=0;i<N;i++){
  const d=dim(i),[s,m]=d,n=tok(i),count=dailyCount(d);
  if(count){requestTotal+=count-1;dailyRows.push(i)}
  if(bots.enabled)botTotals[bots.byDim[D[i]]]+=n;
  pool.set(m,(pool.get(m)||0)+n);sums[s]+=n;agentTotals[agentIdx[s]]+=n;
 }
 models=Array.from(pool.keys()).sort((a,b)=>pool.get(b)-pool.get(a));
 modelIDs=Object.create(null);modelColors=Object.create(null);
 sets={model:models,source:H.sources,agent:agents,route:routes,bot:bots.names};
 function colorList(totals,swatches=colors){
  const a=[];
  totals.map((n,i)=>({n,i})).sort((x,y)=>y.n-x.n).forEach(({i},j)=>{
   a[i]=j<swatches.length?swatches[j]:'hsl('+((j*137.51+103)%360).toFixed(1)+' 63% var(--series-lightness))';
  });return a;
 }
 palette={model:colorList(models.map(m=>pool.get(m))),source:colorList(sums),agent:colorList(agentTotals),route:colorList(routes.map(()=>0))};
 // Keep neutral swatches for the unassigned group alone.
 palette.bot=[...colorList(botTotals.slice(0,bots.unknown),colors.filter((_,i)=>i!==5)),'var(--bot-unknown)'];
 models.forEach((m,i)=>{modelIDs[m]=i;modelColors[m]=palette.model[i]});
 sourceSets=new Map();
 agents.forEach((a,i)=>{
  let members=new Set(agentIdx.flatMap((j,s)=>j===i?[s]:[]));
  sourceSets.set('a'+i,{name:a,members,c:palette.agent[i]});
 });
 const prefixes=new Map();
 H.sources.forEach((label,i)=>{
  const parts=label.split(' · ');if(parts.length<2)return;
  const prefix=parts[0];if(!prefixes.has(prefix))prefixes.set(prefix,new Set());prefixes.get(prefix).add(i)
 });
 let count=0;
 for(const [name,members] of prefixes)if(members.size>1&&!agents.includes(name))sourceSets.set('g'+count++,{name:name+' 合计',members,c:palette.source[[...members][0]]});
}
function sourceHTML(s){
 const name=H.sources[s],agent=H.agents[s];
 return '<span class="srcLabel">'+esc(name)+'</span>'+(name!==agent?'<small class="agentSub">'+esc(agent)+'</small>':'');
}
const matchModel=name=>st.model==='all'||(st.model==='multi'?st.picks.model.includes(modelIDs[name]):modelName(st.model)===name);
function selected(kind){
 const value=st[kind];
 if(value==='multi')return st.picks[kind];
 if(kind==='bot'&&value==='assigned')return [];
 if(kind==='source'&&sourceSets.has(value))return [...sourceSets.get(value).members];
 return value==='all'?[]:[+value]
}
function withoutFilter(kind){
 if(st[kind]==='all')return R.by[kind];
 const saved=st[kind];
 try{
  st[kind]='all';
  return scope().by[kind];
 }finally{st[kind]=saved}
}
const searchLabel=k=>k==='model'?'模型或厂商':k==='source'?'来源或 Agent':labels[k];
function matchesSearch(el,text,q){
 const provider=el.querySelector('.providerMark')?.dataset.provider||'';
 return (text+' '+provider).toLowerCase().includes(q)
}
function multiDialog(kind){
 const chosen=selected(kind),total=withoutFilter(kind);
 let visible=sets[kind].map((name,i)=>({name,i,g:total[i]})).sort((a,b)=>b.g[R.metric]-a.g[R.metric]||b.g.n-a.g.n);
 const options=visible.map(({name,i,g})=>'<label class="pickitem"><input type="checkbox" value="'+i+'" '+(chosen.includes(i)&&chosen.indexOf(i)<4?'checked':'')+'>'+dot(palette[kind][i])+'<span>'+entityLabel(kind,name)+'</span><small>'+(g.n?(unmetered(g)?full(g.n)+' 次请求':costMode()?totalCost(g,true):metricText(g[R.metric],true)):'暂无记录')+'</small></label>').join('');
 dialogue('对比'+(kind==='bot'?' Bot':labels[kind]),'<p>任选 2 至 4 个'+labels[kind]+'，对比当前时段内的用量和趋势。选择会同步到其他页面。</p><div class="pickbox" data-kind="'+kind+'"><label class="menuSearch">'+icon('search')+'<input type="search" placeholder="搜索'+searchLabel(kind)+'" aria-label="搜索'+labels[kind]+'"></label>'+options+'<p class="emptySearch" hidden>没有匹配的结果</p></div><button class="ctrl main" data-act="confirm">应用对比</button>');
 pickState()
}
function pickState(){
 const count=$$('.pickitem input:checked').length;
 $$('.pickitem input:not(:checked)').forEach(e=>e.disabled=count>=4);
 const b=$('#modal [data-act="confirm"]');b.disabled=count<2;
 b.textContent='应用对比 · 已选 '+count+' / 4'
}
document.addEventListener('change',ev=>{if(ev.target.matches('.pickitem input'))pickState()});
document.addEventListener('input',ev=>{
 if(!ev.target.matches('.pickbox input[type=search]'))return;
 const q=ev.target.value.trim().toLowerCase();let hits=0;
 $$('.pickitem').forEach(e=>{e.hidden=!matchesSearch(e,e.querySelector('span').textContent,q);if(!e.hidden)hits++});
 $('.pickbox .emptySearch').hidden=!!hits;$('.pickbox').scrollTop=0;
});
function confirmPicks(){
 const k=$('.pickbox').dataset.kind;
 const list=$$('.pickitem input:checked').map(e=>+e.value);
 if(list.length<2||list.length>4)return;
 st.picks[k]=list;
 if(k==='source')sourceSets.set('multi',{name:list.length+' 个来源',members:new Set(list)});
 update({[k]:'multi',view:k==='bot'?BOT_VIEW:k==='model'?3:1,split:0,bucket:null,status:'all',agSort:null},true)
}
function selectedInfo(){
 let note='',items=[];
 for(const k of ['source','model','bot']){
  const data=R.by[k];
  const ids=selected(k);
  if(st[k]==='multi')items.push('<button data-choose="'+k+'">'+icon('compare')+'<span>'+ids.map(i=>entityLabel(k,sets[k][i])).join(' / ')+'</span></button>');
  if(ids.length>1&&st.view!==2){
   const idle=ids.filter(i=>!data[i].n).map(i=>esc(sets[k][i]));
   if(idle.length)note+='<div class="absent">'+icon('info')+'<span>当前筛选下没有记录的'+labels[k]+'有 '+idle.join('、')+'</span></div>';
  }
 }
 return {note,items:items.join('')}
}

function restrictAgent(i){
 const key='a'+i,all=[...sourceSets.get(key).members];
 const keep=all.filter(sourceOK);
 if(keep.length===all.length)return key;
 if(keep.length===1)return String(keep[0]);
 st.picks.source=keep;
 sourceSets.set('multi',{name:keep.length+' 个来源',members:new Set(keep)});
 return 'multi';
}

let live=false, dataScope='', snapshotId='',rateRevision='',generation=0, syncPending=false, syncing=false, savingRate=false;
let hostState={busy:false, interval:5, error:''};
const ask=(name,input={})=>orca.plugin.request(name,input);
const sourceTitle=()=>hostState.access?'本地直读 · '+hostState.access.selected.length+' 个来源':'本地直读';
const syncLabel=()=>hostState.interval?'每 '+hostState.interval+' 分钟更新':'仅手动更新';
const historyOnly=()=>!!R&&Math.min(R.end,st.bucket?.[1]??Infinity)<=asTime(rangeAnchor());
const needsYear=()=>live&&(st.preset===4?(!H||dayNum(H.at)<364||dayNum(H.at)!==rangeAnchor()):st.preset===null&&st.from<0);
let requestingYear=false;
async function requestYear(){
 if(!live||requestingYear||hostState.historyPending)return;
 requestingYear=true;presentState();
 try{
  const response=await ask('history');
  if(!response.ok)toast(response.error||'请稍后重试');
 }catch{problem()}
 finally{requestingYear=false;syncLive()}
}
function yearPlaceholder(){
 const loading=requestingYear||hostState.historyPending||hostState.busy;
 const explanation=loading?'首次读取近 365 天可能需要一些时间。可以先查看其他日期。':'本地快照未覆盖所选日期。加载后可查询近 365 个自然日。';
 return '<section class="panel pending" role="status"><div class="accIcon">'+icon('calendar')+'</div><h2>'+(loading?'正在读取近一年用量':'需要加载历史记录')+'</h2><p>'+explanation+'</p>'+(loading?'':'<button data-act="history" class="ctrl main">加载近一年</button>')+'</section>';
}
function accessForm(){
 const {readers,selected}=hostState.access;
 const options=readers.map(r=>'<label><input type="checkbox" value="'+esc(r.id)+'" '+
   (selected.includes(r.id)?'checked':'')+'><span><b>'+esc(r.name)+'</b><small>'+esc(r.detail)+'</small></span></label>').join('');
 return '<form id="readerAccess"><p>只在本机统计用量，不保存对话正文，不更改账号或切换设置。</p>'+
   '<div class="readers">'+options+'</div><div class="grantFoot"><button type="button" class="textbtn" data-act="toggleReaders">全选</button>'+
   '<button type="submit" class="ctrl main">保存选择</button></div><p role="alert"></p></form>'
}
function updateAccess(){
 const form=$('#readerAccess');
 if(!form)return;
 const count=form.querySelectorAll('input:checked').length;
 const apply=form.querySelector('[type=submit]');
 apply.disabled=!count&&!hostState.access.selected.length;
 apply.textContent=count?'允许读取 '+count+' 个来源':hostState.access.selected.length?'停止读取':'开始统计';
 form.querySelector('[type=button]').textContent=count===hostState.access.readers.length?'取消全选':'全选';
}
document.addEventListener('change',e=>{if(e.target.closest('#readerAccess'))updateAccess()});
document.addEventListener('submit',async ev=>{
 const f=ev.target;
 if(f.id!=='readerAccess')return;
 ev.preventDefault();
 const ids=Array.from(f.querySelectorAll('input:checked'),el=>el.value);
 f.querySelector('[type=submit]').disabled=true;
 try{
  if(!(await ask('access',{ids})).ok)throw Error();
  $('#modal').close();syncLive();
 }catch{
  f.querySelector('[role=alert]').textContent='无法保存选择，请重试。';updateAccess()
 }
});
function presentState(){
 const el=$('#atlasState'),btn=$('#sync'),s=hostState;
 const locked=!!(live&&s.access&&!s.access.selected.length);
 btn.hidden=!live||locked;btn.disabled=s.busy;btn.classList.toggle('rotating',!!s.busy);
 const progress=s.scanDays===365?'读取近一年':s.scanDays===30?'核对 30 天':s.scanDays===1?'更新今天':'同步中';
 const period=s.historyDays===365?'近一年':'近 30 天';
 btn.title=s.busy?progress:needsYear()?'加载近一年':historyOnly()?'刷新'+period:'刷新今天 · 按住 Shift 点击可重读'+period;
 btn.setAttribute('aria-label',btn.title);btn.setAttribute('aria-busy',String(!!s.busy));
 const when=H?stamp(H.at):'';
 $('#stamp').innerHTML='<i class="live"></i><span class="syncMode">'+(live?(s.busy?progress:s.interval?'自动更新':'手动更新'):'本地快照')+'</span><span class="time">'+(when?' '+when:'')+'</span>'+icon('info');
 $('#stamp').title=live?sourceTitle()+' · '+syncLabel()+(when?' · 快照 '+when:''):'查看文件快照信息';
 $('#stamp').disabled=!R&&!s.access;
 if(live&&s.access&&!R){
  $('#stamp').innerHTML=icon('layers')+'<span class="syncMode">本地来源</span>';
  $('#stamp').dataset.act='readers';
 }else $('#stamp').dataset.act='info';
 $('#stamp').setAttribute('aria-label',$('#stamp').textContent.trim()+'，'+$('#stamp').title);
 $('#stamp').classList.toggle('stale',!!s.error||!!(H&&rangeAnchor()>dayNum(H.at)));
 el.hidden=!s.error;el.className='notice warn';el.textContent=s.error+(s.error&&R&&!needsYear()?' 当前显示上次成功的快照。':'');
 if(locked){
  $('header').inert=false;
  if(!$('#main #readerAccess')){
   $('#modal #readerAccess')?.remove();
   $('#main').innerHTML='<section class="panel onboarding"><div class="localBadge">'+icon('layers')+' 本地直读</div><h2>选择要统计的工具</h2>'+accessForm()+'</section>';
   updateAccess();
  }
  return;
 }
 if(needsYear()){
  $('header').inert=false;
  $('#main').innerHTML=yearPlaceholder();
  return;
 }
 if(!R&&live){
  $('header').inert=false;
  $('#main').innerHTML='<section class="panel pending"><div class="accIcon">'+icon('layers')+'</div><h2>'+(s.busy?'正在读取本机用量':'尚未载入用量')+'</h2><p>'+esc(sourceTitle())+' · '+syncLabel()+'</p>'+(s.busy?'<p>首次读取可能需要几分钟，完成后将自动显示。</p>':'<button data-act="sync" class="ctrl main">立即刷新</button><button class="textbtn" data-act="history">查询近一年</button>')+'</section>';
 }
}
function problem(){
 hostState={...hostState,busy:false,error:live?'暂时无法同步用量，请检查插件是否已启用。':'无法读取 Token Atlas 文件。可从标签页的「＋」菜单新建用量看板。'};
 presentState();
 if(!live&&!R)$('#main').replaceChildren();
}
function restoreSelection(before){
 if(!before)return;
 if((st.status==='日汇总'&&!dailyRows.length)||(st.status==='仅请求'&&!H.dims.some(requestOnly)))st.status='all';
 const restored=bots.restore(before.bots,st.bot,st.picks.bot);
 st.bot=restored.key;st.picks.bot=restored.picks;
 if(!bots.enabled&&st.view===BOT_VIEW)st.view=0;
 const offsetDays=(before.begin-H.begin)/day;
 if(st.preset===null){
  st.from+=offsetDays;st.to+=offsetDays;
  // Negative indexes are valid while an older custom range awaits its scan.
  const min=live?rangeAnchor()-364:0;
  if(st.to<min||st.from>rangeAnchor()){st.preset=0;st.bucket=null}
  else{st.from=Math.max(min,st.from);st.to=Math.min(rangeAnchor(),st.to)}
 }
 for(const k of ['source','model','route']){
  if(st[k]==='all')continue;
  const key=st[k];
  if(k==='source'&&key!=='multi'&&before.groups.has(key)){
   const group=before.groups.get(key);
   st[k]=[...sourceSets].find(([id,g])=>id[0]===key[0]&&g.name===group.name)?.[0]||'all';
   continue;
  }
  const values=(key==='multi'?st.picks[k]:[Number(key)]).map(i=>sets[k].indexOf(before.sets[k][i])).filter(i=>i>=0);
  st[k]=values.length>1?'multi':values.length===1?String(values[0]):'all';
  if(st[k]==='multi'){
   st.picks[k]=values;
   if(k==='source')sourceSets.set('multi',{name:values.length+' 个来源',members:new Set(values)});
  }
 }
}
function installData({header,columns}){
 const before=R?{sets,groups:sourceSets,begin:H.begin,bots}:null;
 H=header;N=header.n;
 [T,D,I,O,C,W,F,L,S,baseP]=columns;
 prepare();restoreSelection(before);render();
 $('header').inert=false;presentState();
}
async function openSnapshot(text){
 const which=++generation;
 snapshotId='';
 if(st.preset===4)st.preset=0;
 live=text.trim()==='Token Atlas · Live Dashboard v1';
 if(live){syncLive();return}
 try{
  const loaded=await decode(text);
  if(which!==generation)return;
  hostState={busy:false,interval:0,error:''};rateMap=new Map();sweMode='list';
  $('#modal').close();installData(loaded);
 }catch{if(which===generation)problem()}
}
async function fetchSnapshot(s,which){
 async function transfer(parts,base){
  const chunks=[];
  for(let i=0;i<parts;i+=3){
   const batch=await Promise.all(Array.from({length:Math.min(3,parts-i)},(_,k)=>
     ask('part',{version:s.version,index:i+k,...(base?{base}:{})})));
   if(which!==generation||batch.includes(null))return null;
   chunks.push(...batch);
  }
  return decodeBase64(chunks.join(''));
 }
 if(H&&snapshotId&&s.patch?.base===snapshotId){
  try{
   const prefix=await transfer(s.patch.parts,snapshotId);
   if(!prefix)return null;
   return restoreHistory({header:H,columns:[T,D,I,O,C,W,F,L,S,baseP]},prefix);
  }catch{/* Missing or inconsistent patch: read the authoritative complete snapshot. */}
 }
 return transfer(s.parts);
}
async function syncLive(){
 if(!live)return;
 if(syncing||savingRate||$('#modal').open){syncPending=true;return}
 syncing=true;syncPending=false;
 const which=generation;
 try{
  const s=await ask('state');
  if(which!==generation)return;
  appearance.received(s.appearance);
  if(dataScope&&dataScope!==s.source){
   $('#main').replaceChildren();
   clearTimeout(rolloverTimer);st=fresh();H=R=null;snapshotId='';
   $('#nav').replaceChildren();$('#toolbar').replaceChildren();$('#footer').replaceChildren();
  }
  const intervalChanged=hostState.interval!==s.interval;
  dataScope=s.source;hostState=s.parts&&s.version!==snapshotId&&!s.busy?{...s,busy:true,scanDays:0}:s;presentState();
  if(intervalChanged&&R)toolbar();
  if(!s.parts)return;
  if(s.version===snapshotId){
   if(rateRevision!==s.revision&&R){
    rateMap=new Map(s.rates);rateRevision=s.revision;sweMode=sweModeOrDefault(s.sweMode);applyPrices();render();
   }
   return;
  }
  const loaded=await fetchSnapshot(s,which);
  if(which!==generation)return;
  if(!loaded||$('#modal').open||savingRate){syncPending=true;return}
  hostState=s;
  rateMap=new Map(s.rates);rateRevision=s.revision;sweMode=sweModeOrDefault(s.sweMode);
  installData(loaded);snapshotId=s.version;
 }catch{if(which===generation)problem()}
 finally{
  syncing=false;
  if(syncPending&&!$('#modal').open&&!savingRate)setTimeout(syncLive,100);
 }
}
async function refreshLive(force=false){
 if(!live||hostState.busy)return;
 if(needsYear())return requestYear();
 const full=force||historyOnly();
 hostState={...hostState,busy:true,scanDays:full?hostState.historyDays||30:1};presentState();
 try{
  const response=await ask('refresh',{full,force});
  if(!response.ok)toast(response.error||'稍后重试');
  syncLive();
 }catch{problem()}
}
$('#modal').addEventListener('close',()=>{
 if(!$('#modal').open)$('#modal #readerAccess')?.remove();
 if(syncPending)syncLive();
});

function paintTheme(mode,scheme){
 const root=document.documentElement;
 root.dataset.appearance=mode;
 for(const b of $$('[data-appearance-choice]'))b.setAttribute('aria-pressed',String(b.dataset.appearanceChoice===mode));
 if(root.dataset.theme===scheme)return;
 root.dataset.theme=scheme;
 ribbons();
}
function sum(){return {speed:speedStats(),daily:0,only:0,usd:0,priced:0,manual:0,standard:0,swe:0,sweList:0,sweUsd:0,n:0,t:0,i:0,c:0,w:0,o:0,f:0,fc:0,l:0,lc:0,last:0,fail:0,can:0}}
function add(g,r,total){
 const d=dim(r),summary=dailyCount(d),count=summary||1;
 if(requestOnly(d)){g.only++;g.n++;if(!g.last)g.last=T[r];return}
 if(summary){g.daily+=count;g.fail+=count-d[7]}
 else addSpeed(g.speed,O[r],F[r],L[r],d[3]);
 if(P[r]!==NA){
  g.priced+=count;g.usd+=P[r];
  if(origins[r]===1)g.manual+=count;
  if(origins[r]>=8)g.standard+=count;
  if(isSweQuote(origins[r])){g.swe+=count;g.sweList+=sweListCost(I[r],O[r],C[r]);g.sweUsd+=P[r]}
 }
 g.n+=count;g.t+=total;g.i+=I[r];g.o+=O[r];g.c+=C[r];g.w+=W[r];if(F[r]){g.f+=F[r];g.fc++}if(L[r]){g.l+=L[r];g.lc++}if(!g.last)g.last=T[r];
 if(d[3]==='失败')g.fail++;else if(d[3]==='取消')g.can++
}
function sourceOK(s){return st.source==='all'||sourceSets.get(st.source)?.members.has(s)||st.source===String(s)}
function routeOK(route){return st.route==='all'||routes[+st.route]===route}
const botOK=d=>bots.matches(bots.byDim[d],st.bot,st.picks.bot);
function scope(){
 const start=asTime(st.from),end=asTime(st.to+1),days=st.to-st.from+1;
 const kind=st.view===BOT_VIEW?'bot':st.view===1?['source','agent','route'][st.split]:'model';
 const ok=H.dims.map(([s,m,,status,route],d)=>botOK(d)&&sourceOK(s)&&routeOK(route)&&matchModel(m)&&(st.view!==2||st.status==='all'||st.status===status));
 // A daily rollup has a calendar date only. Never place it inside a partial day.
 const min=st.bucket?Math.max(start,st.bucket[0]):start,max=st.bucket?Math.min(st.bucket[1],end):end;
 const hasDaily=dailyRows.some(i=>T[i]>=min&&T[i]+day<=max&&ok[D[i]]);
 const {ranges,secs,byDay,period}=trendTimeline(start,end,H.at,hasDaily);
 const indexes=H.dims.map(([s,m,,,route],d)=>({source:s,agent:agentIdx[s],route:routes.indexOf(route),model:modelIDs[m],bot:bots.byDim[d]}));
 const a=sum(),by={source:H.sources.map(sum),model:models.map(sum),agent:agents.map(sum),route:routes.map(sum),bot:bots.names.map(sum)};
 const bins=ranges.map(({start,end})=>({start,end,speed:speedStats(),total:0,count:0,only:0,requestCounts:Object.create(null),missing:0,gaps:Object.create(null),counts:Object.create(null),values:Object.create(null)})),dayList=Array.from({length:days},sum);
 const calendar=period==='month'||(hasDaily&&days>30);
 const heat=Array.from({length:calendar?0:Math.min(7,days)},()=>Array(24).fill(0));
 const heatOnly=heat.map(row=>row.slice()),heatMissing=heat.map(row=>row.slice()),heatCount=heat.map(row=>row.slice()),ids=[],sessions=new Set();
 for(let i=0;i<N;i++){
  let ts=T[i];if(ts>=max)continue;if(ts<min)break;if(!ok[D[i]])continue;
  const summary=dailyCount(dim(i)),count=summary||1;
  if(summary&&ts+day>max)continue;
  const ix=indexes[D[i]],total=tok(i),off=ts-start,di=Math.floor(off/day);
  add(a,i,total);add(by.source[ix.source],i,total);add(by.model[ix.model],i,total);add(by.agent[ix.agent],i,total);add(by.route[ix.route],i,total);
  if(bots.enabled)add(by.bot[ix.bot],i,total);
  add(dayList[di],i,total);if(S[i])sessions.add(S[i]);ids.push(i);
  const val=st.metric===0?total:st.metric===1?count:P[i]===NA?0:P[i],key=sets[kind][ix[kind]],b=bins[byDay?byDay[di]:Math.floor(off/secs)];
  if(requestOnly(dim(i))){
   b.only++;
   b.requestCounts[key]=(b.requestCounts[key]||0)+1;
  }else if(!summary)addSpeed(b.speed,O[i],F[i],L[i],dim(i)[3]);
  b.counts[key]=(b.counts[key]||0)+count;
  b.count+=count;b.total+=val;b.values[key]=(b.values[key]||0)+val;
  if(!calendar&&!summary){
   const hd=days>7?(Math.floor((start+offset)/day)+di+3)%7:di,hh=Math.floor(off/hr)%24;
   heat[hd][hh]+=val;
   heatCount[hd][hh]++;
   if(requestOnly(dim(i)))heatOnly[hd][hh]++;
   if(costMode()&&P[i]===NA)heatMissing[hd][hh]++;
  }
  if(costMode()){
    if(P[i]===NA){b.missing+=count;b.gaps[key]=(b.gaps[key]||0)+count}
  }
 }
 const metric=['t','n','usd'][st.metric];
 const ranked=k=>by[k].map((g,i)=>({i,v:g[metric],n:g.n,t:g.t,name:sets[k][i],c:palette[k][i],g})).filter(o=>o.n).sort((a,b)=>b.v-a.v||(costMode()?Number(!!b.g.priced)-Number(!!a.g.priced):0)||b.n-a.n);
 const list=ranked(kind);
 let keys=list;
 if(kind!=='model'&&list.length>4){
  const top=list.slice(0,3),other=sum();
  for(const {g} of list.slice(3))for(const key of ['n','t','usd','priced','only','manual','swe','sweList','sweUsd'])other[key]+=g[key];
  const choices=kind==='bot'?[3,4,6,7]:[3,5,4,6];
  const c=choices.map(i=>colors[i]).find(c=>!top.some(k=>k.c===c));
  keys=[...top,{i:-1,g:other,v:other[metric],name:'其他',c}];
 }
 return{a,by,bins,dayList,calendar,heat,heatMissing,heatCount,heatOnly,ids,days,secs,period,start,end,sessions:sessions.size,keys,list,metric,kind,agentList:ranked('agent'),sourceList:ranked('source')};
}

function botName(key){
 if(key==='all')return '全部 Bot';
 if(key==='assigned')return '仅看 Bot';
 if(key==='multi')return st.picks.bot.length+' 个分组';
 return bots.names[+key];
}
function toolbar(){
 const view=st.view,all=st.source==='all',mod=st.model==='all',days=st.to-st.from+1;
 const ranges=rangesFor(anchorDay),match=st.preset??-1;
 const sel=(name,k,v,label,isActive)=>'<button class="ctrl '+(isActive?'active':'')+'" data-menu="'+name+'" aria-haspopup="true" title="'+esc(label)+'">'+(name==='model'&&isActive&&st.model!=='multi'&&providerMark(v)||icon(k))+'<span>'+esc(v)+'</span>'+icon('down','chev')+'</button>';
 const pages=bots.enabled?[0,BOT_VIEW,3,1,2]:[0,3,1,2];
 $('#nav').innerHTML=pages.map(i=>{let [ico,name]=NAV[i];return '<button data-nav="'+i+'" '+(view===i?'aria-current="page"':'')+'>'+icon(ico)+name+'</button>'}).join('');
 presentState();
 document.title=NAV[view][1]+' · Token Atlas';
 const botSelector=bots.enabled?sel('bot','bot',botName(st.bot),'按 Orca Bot 筛选 · '+botName(st.bot),st.bot!=='all'):'';
 $('#toolbar').innerHTML='<h1>'+NAV[view][1]+'</h1><div class="filters"><div class="range">'+ranges.map(([n,f,t],i)=>'<button data-preset="'+i+'" data-from="'+f+'" data-to="'+t+'" class="'+active(match===i)+'" title="'+(f===t?date(asTime(f)):date(asTime(f))+' – '+date(asTime(t)))+'">'+n+'</button>').join('')+'<button data-act="calendar" class="custom '+active(match<0)+'" aria-label="自定义日期" title="自定义日期">'+icon('calendar')+(match<0?md(asTime(st.from))+(days>1?' – '+md(asTime(st.to)):''):'')+'</button></div>'+botSelector+sel('source','layers',sourceName(st.source),'按来源筛选',!all)+sel('model','box',modelName(st.model),'按模型筛选',!mod)+'<button data-act="export" class="ctrl export" title="导出筛选后的请求 CSV" aria-label="导出 CSV" '+(!R.a.n?'disabled':'')+'>'+icon('download')+'<span>导出</span></button></div>';
 $('#footer').innerHTML='<div class="row">'+icon('lock')+(live?'Orca · '+sourceTitle()+' · '+syncLabel():'本地文件快照')+' · 北京时间 <time>'+date(R.start)+(R.days>1?' 至 '+date(R.end-day):'')+'</time></div><button data-act="info">统计口径与更新方法 '+icon('info')+'</button>';
}
const rateNote='优先用输出 Token 总数除以各请求首字后的耗时之和。没有首字计时，或首字后不足 0.5 秒时，改用包含等待的总耗时估算（≈），两组分开统计。仅计入有输出、总耗时至少 0.5 秒且计时有效的正常请求。';
const requestSpeed=r=>addSpeed(speedStats(),O[r],F[r],L[r],dim(r)[3]);
const rateLabel=s=>speedBasis(s)?speedText(s)+' Token/s':'—';
const speedCell=s=>'<td class="speedCell" title="'+esc(speedHint(s))+'">'+esc(rateLabel(s))+'</td>';
const rateTip=s=>speedBasis(s)?'<div class="tipSpeed">输出速度 <b>'+esc(rateLabel(s))+'</b> · '+full(s.n||s.estimatedN)+' 次计时</div>':'';
function speedKPI(s){
 const n=s.n||s.estimatedN,v=speedValue(s);
 const value=v>=10000?(s.n?'':'≈')+short(v,1):speedText(s);
 return '<div class="kpi speedTile" data-symbol="speed" data-help="'+esc(speedHint(s))+'｜点击查看分时速度与模型排行">'+
  '<button data-act="speed"><span class="label">'+icon('speed')+'输出速度 '+icon('next')+'</span>'+
  '<span class="value">'+esc(value)+(n?'<small>Token/s</small>':'')+'</span>'+
  '<span class="sub">'+(n?(s.n?'首字后':'含等待')+' · '+full(n)+' 次':'暂无有效计时')+'</span></button></div>';
}
function speedReport(estimated=!R.a.speed.n&&!!R.a.speed.estimatedN){
 const s=R.a.speed, count=s=>estimated?s.estimatedN:s.n, rate=s=>speedValue(s,estimated);
 const n=count(s), amount=estimated?s.estimatedTokens:s.tokens, ms=estimated?s.estimatedMs:s.ms;
 const tabs=switcher('speed-mode',[['扣除首字等待'],['含等待估算']],Number(estimated));
 const ranked=R.by.model.map((g,i)=>({i,n:count(g.speed),v:rate(g.speed),speed:g.speed}))
  .filter(k=>k.n).sort((a,b)=>b.v-a.v||b.n-a.n);
 const rows=ranked.map(k=>'<button class="speedRow" data-drill="model,'+k.i+'" title="查看 '+esc(models[k.i])+' 的请求">'+
  '<span>'+modelLabel(models[k.i])+'</span><i><i style="width:'+100*k.v/ranked[0].v+'%;background:'+palette.model[k.i]+'"></i></i>'+
  '<small>'+full(k.n)+' 次</small><b>'+esc(speedText(k.speed,estimated))+'</b>'+icon('next')+'</button>').join('');
 const peak=Math.max(0,...R.bins.map(b=>rate(b.speed)||0));
 const bars=R.bins.map((b,i)=>{
  if(!count(b.speed))return '<span aria-hidden="true"></span>';
  const label=intervalTitle(b)+' · '+speedText(b.speed,estimated)+' Token/s · '+full(count(b.speed))+' 次';
  return '<button data-speed-bin="'+i+'" aria-label="'+esc(label)+'"><i style="height:'+rate(b.speed)/peak*100+'%"></i></button>';
 }).join('');
 const legend=date(R.start)+(R.days>1?' – '+date(R.end-day):'')+' · '+full(n)+' 次计时';
 const summary='<div class="speedSummary"><div><b>'+esc(speedText(s,estimated))+'</b> Token/s</div><span>'+legend+'<br>'+full(amount)+' 输出 Token / '+full(ms/1000)+' 秒</span></div>';
 const labels=R.bins.map((b,i)=>{
  const label=R.period==='month'?md(b.start).slice(0,2)+' 月':R.days===1&&R.period==='fixed'?hm(b.start):md(b.start);
  const every=Math.ceil(R.bins.length/5);
  return i%every?'':'<span style="left:'+(100*(i+.5)/R.bins.length)+'%">'+label+'</span>';
 }).join('');
 const graph='<div class="speedBars">'+bars+'</div><div class="speedTicks">'+labels+'</div><div class="speedPeriod" aria-live="polite"></div>';
 const modelsTable='<div class="speedHeading"><b>模型排行</b><span>计时次数 · Token/s</span></div>'+rows;
 const empty='<div class="infobox">当前筛选下没有'+(estimated?'需要估算':'可扣除首字等待')+'的请求。</div>';
 dialogue('输出速度','<div class="speedReport">'+tabs+(n?summary+graph+modelsTable:empty)+
  '<p>'+rateNote+'部分记录包含工具执行时间，速度仅反映本地请求体验。</p></div>');
 if(n){
  const caption=$('.speedPeriod'),chart=$('.speedBars');
  const hint='峰值 '+(estimated?'≈':'')+full(+peak.toFixed(1))+' Token/s · 点击柱形查看该时段请求';
  const indicate=e=>{caption.textContent=e.target.closest('button')?.getAttribute('aria-label')||hint};
  chart.onpointerover=chart.onfocusin=indicate;
  chart.onpointerleave=chart.onfocusout=()=>{caption.textContent=hint};
  caption.textContent=hint;
 }
}
function kpis(){
 let a=R.a,q=parts(a.t),unit=(v,u)=>v+'<small>'+u+'</small>';
 const tile=(ico,name,main,txt,tip)=>'<div class="kpi" data-symbol="'+ico+'" data-help="'+esc(tip)+'"><div class="label">'+icon(ico)+name+'</div><div class="value">'+main+'</div><div class="sub">'+txt+'</div></div>';
 if(unmetered(a)){
  const peak=R.dayList.reduce((best,g,i)=>g.n>R.dayList[best].n?i:best,0);
  const recent=md(a.last)+' '+hm(a.last),activeDays=R.dayList.filter(g=>g.n).length;
  return '<div class="kpis requestKpis"><canvas aria-hidden="true" id="ribbon"></canvas>'+
   tile('wave','用户请求',full(a.n),'按请求 ID 去重','一次用户请求可能触发多次模型调用')+
   tile('layers','会话数',full(R.sessions),'最近 '+recent,'同一会话跨天或切换模型只计一次')+
   tile('calendar','活跃天数',full(activeDays),'所选范围 '+full(R.days)+' 天','按北京时间统计发出请求的日期')+
   tile('bars','单日峰值',unit(full(R.dayList[peak].n),'次'),date(R.start+peak*day),'单日请求数最高的日期，同量时显示最早一天')+'</div>';
 }
 return '<div class="kpis"><canvas aria-hidden="true" id="ribbon"></canvas>'+
 tile('layers','Token 总量',unit(...q)+(a.only?'<small>+</small>':''),'新输入 '+short(a.i,1)+' · 输出 '+short(a.o,1),tokenSummary(a)+'｜新输入 '+full(a.i)+'｜缓存读取 '+full(a.c)+'｜缓存写入 '+full(a.w)+'｜输出 '+full(a.o))+
 tile('wave','请求次数',full(a.n),R.sessions?'涉及 '+full(R.sessions)+' 个会话':R.a.n?'未提供会话标识':'暂无记录','有记录的请求 '+full(a.n)+(a.only?'｜含 '+full(a.only)+' 条 Cursor 用户请求，未记录结果':'')+'｜包含失败 '+a.fail+' 次、取消 '+a.can+' 次｜无会话标识的请求不计入会话数')+
 costKPI(a)+
 tile('cache','缓存命中率',a.i+a.c+a.w?unit((100*a.c/(a.i+a.c+a.w)).toFixed(2),'%'):'—','缓存读取 '+short(a.c),'缓存读取 ÷ 全部输入｜全部输入含新输入、缓存读取和写入')+
 tile('clock','平均首字耗时',a.fc?unit((a.f/a.fc/1000).toFixed(2),'s'):'—',full(a.fc)+' 次计时','从发出请求到收到首个 Token｜仅统计有首字耗时的请求｜全程平均耗时 '+elapsed(a.l/a.lc))+
 speedKPI(a.speed)+'</div>'
}
function ribbons(){
 const c=$('#ribbon');if(!c||!c.clientWidth||!c.clientHeight)return;
 const dark=document.documentElement.dataset.theme==='dark',d=Math.min(devicePixelRatio||1,2);
 c.width=c.clientWidth*d;c.height=c.clientHeight*d;
 const ctx=c.getContext('2d'),ink=ctx.createLinearGradient(0,0,1340,0);
 // Keep the waves low and away from the extra price row on narrow screens.
 const small=innerWidth<=580;
 if(small)ctx.translate(-c.width*.22,0);
 ctx.scale(c.width/1340*(small?1.84:innerWidth<=980?1.14:1),c.height/172);
 const stops=dark?['#aa98ff','#8767fa','#618cff','#27b7ca','#578ffa','#a68bff','#64d9f1']:
  ['#8772f3','#9a7af4','#677cef','#22b8c4','#5c87f7','#946bf9','#679bf6'];
 stops.forEach((cl,i)=>ink.addColorStop(i/6,cl));
 ctx.strokeStyle=ink;
 // A shallow ribbon along the bottom edge leaves a quiet area behind the figures.
 for(let i=0;i<34;i++){
  const t=i/33;ctx.beginPath();ctx.moveTo(-5,133+70*t);
  ctx.bezierCurveTo(136,213-56*t,244,119+88*t,395,151+34*t);
  ctx.bezierCurveTo(557,192-32*t,616,115+86*t,802,155+32*t);
  ctx.bezierCurveTo(959,194-60*t,1058,114+98*t,1173,148+8*t);
  ctx.bezierCurveTo(1267,182-9*t,1283,81-68*t,1352,100-75*t);
  ctx.globalAlpha=(dark ? .18 : .13)+(dark ? .48 : .32)*(1-t)**6;
  ctx.lineWidth=i===0?1.35:.7;ctx.stroke();
 }
}
// All indexes are days since the first Beijing midnight in the snapshot.
// A preset follows the clock. A custom selection and an imported file stay anchored.
let anchorDay,rolloverTimer;
const rangeAnchor=()=>dayNum(imported?H.at:Date.now()/1000);
function rangesFor(d){
 return [[imported?'最后一天':'今天',d,d],[imported?'前一天':'昨天',d-1,d-1],
         ['近 7 天',d-6,d],['近 30 天',d-29,d],
         ...(live||dayNum(H.at)>=364?[['近一年',d-364,d]]:[])];
}
function alignRange(){
 anchorDay=rangeAnchor();
 if(st.preset!==null){
  const [,from,to]=rangesFor(anchorDay)[st.preset];
  if(st.from!==from||st.to!==to){st.from=from;st.to=to;st.page=0;st.bucket=null}
 }
 clearTimeout(rolloverTimer);
 if(!imported)rolloverTimer=setTimeout(checkDay,Math.max(1,asTime(anchorDay+1)*1000-Date.now()));
}
function checkDay(){
 if(!R||imported)return;
 if(anchorDay!==rangeAnchor())render();
 else alignRange();
}
window.addEventListener('pageshow',checkDay);
window.addEventListener('focus',checkDay);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkDay()});
function coverageNotice(){
 if(imported||anchorDay<=dayNum(H.at)||R.end<=asTime(dayNum(H.at)))return '';
 const cutoff=date(H.at)+' '+hm(H.at);
 return '<div class="notice stale" role="status">'+icon('clock')+'<span>快照截至 '+cutoff+'，所选时段的用量尚未采集完整。'+(live?'点击右上角刷新按钮更新。':'请在标签页的「＋」菜单选择「Token Atlas 用量看板」查看最新记录。')+'</span><button data-act="info">更新说明 '+icon('next')+'</button></div>';
}
function noCoverage(){
 const when=st.preset===0?'今天':st.preset===1?'昨天':'所选时段';
 return '<section class="panel pending"><div class="accIcon">'+icon('calendar')+'</div><h2>'+when+'的用量尚未采集</h2><p>本地快照截至 '+date(H.at)+' '+hm(H.at)+'。'+(live?'请点击右上角刷新按钮。':'请在标签页的「＋」菜单选择「Token Atlas 用量看板」查看最新记录。')+'</p><button class="ctrl" data-latest>查看 '+md(H.at)+' 的记录 '+icon('go')+'</button></section>';
}

function render(){
 alignRange();
 hidePop();hideTip();R=scope();
 // In a Cursor-only view draw the metric that actually exists, then restore
 // the previous metric as soon as the filter includes metered data again.
 if(unmetered(R.a)&&st.metric!==1){
  st.previousMetric=st.metric;st.metric=1;R=scope();
 }else if(!unmetered(R.a)&&st.previousMetric!==undefined){
  st.metric=st.previousMetric;delete st.previousMetric;R=scope();
 }
 st.page=Math.max(0,Math.min(st.page,Math.ceil(R.ids.length/pageSize)-1));toolbar();
 if(needsYear()){
  $('#toolbar [data-act="export"]').disabled=true;
  return;
 }
 let msg='';
 if(imported)msg='<div class="notice">'+icon('upload')+'<span>临时预览 · '+full(requestTotal)+' 次请求，截止 '+date(H.at)+(H.omitted?'，跳过 '+full(H.omitted)+' 条无效或范围外记录':'')+'</span><button data-act="restore">返回本地快照 '+icon('go')+'</button></div>';
 if(H.warnings?.length)msg+='<div class="notice warn">'+icon('info')+'<span>'+esc(H.warnings.join(' '))+'</span></div>';
 if(N&&T[N-1]>=R.start+day&&(R.days>30||R.end<=T[N-1])){
  msg+='<div class="notice">'+icon('calendar')+'<span>当前来源最早的可用记录为 '+date(T[N-1])+'，更早的日期没有可用记录。</span></div>';
 }
 if(R.a.daily){
  const detail=st.view===2&&st.status==='日汇总'?'':'<button data-act="dailyRows">查看日汇总 '+icon('next')+'</button>';
  msg+='<div class="notice">'+icon('calendar')+'<span>含 CC Switch 补录的 '+full(R.a.daily)+' 次 Claude Code 请求。日汇总不含具体时刻、会话、Bot 和速度。</span>'+detail+'</div>';
 }
 if(R.a.only){
  const detail=unmetered(R.a)?(st.view===2?'':'<button data-act="cursorRows">查看请求 '+icon('next')+'</button>'):
   '<button data-act="showCursor">查看 Cursor '+icon('next')+'</button>';
  msg+='<div class="notice cursorNote">'+icon('wave')+'<span>Cursor · '+full(R.a.only)+' 条用户请求，按请求 ID 去重。仅统计时间、模型和会话，不计入 Token、费用或速度。</span>'+detail+'</div>';
 }
 const chosen=selectedInfo();
 const chips=(st.bucket||st.model!=='all'||st.source!=='all'||st.bot!=='all'||st.status!=='all'||st.route!=='all')?'<div class="pills">'+chosen.items+(st.bucket?'<button data-act="clearbucket">'+bucketLabel(st.bucket)+' '+icon('close')+'</button>':'')+(st.route!=='all'?'<button data-act="unroute"><span>'+esc(routes[+st.route])+'</span>'+icon('close')+'</button>':'')+'<button class="textbtn" data-act="clear">'+icon('close')+'清除筛选</button></div>':'';
 const uncovered=!imported&&R.start>H.at;
 if(!uncovered)msg+=coverageNotice();
 let pricingNote='';
 if(!uncovered&&R.a.n&&!unmetered(R.a)&&(missing(R.a)||R.a.manual||R.a.swe)){
  const note=(R.a.swe?'SWE-2.1 · '+SWE_MODES[sweMode]+' '+dollarsFor(R.a.sweUsd)+'，Pro / Max / Teams 本地可免额外费用。':'')+
    (missing(R.a)?full(missing(R.a))+' 次未计价。':'');
  pricingNote='<div class="notice priceNotice">'+icon('coin')+'<span>'+note+(R.a.manual?full(R.a.manual)+' 次使用自定义单价。':'')+'</span><button data-act="costs">费用明细与单价 '+icon('next')+'</button></div>'
 }
 if(st.view!==0)msg+=pricingNote;
 let content;
 if(uncovered)content=noCoverage();
 else if(st.view===2)content=details();
 else if(st.view===0)content='<section class="summaryCard" aria-label="用量概览">'+kpis()+pricingNote+'</section>'+charts()+
  (R.calendar?'<div class="split calendarRow">'+calendarPanel()+agentPanel():'<div class="split lower">'+agentPanel()+heatPanel())+'</div>';
 else content=comparison()+charts()+daily();
 $('#main').innerHTML=msg+chips+(uncovered?'':chosen.note)+content;
 if(st.view!==2){ribbons();drawChart()}
}

const none=(s='当前条件下没有调用记录')=>'<div class="empty">'+icon('bars')+s+'</div>';
const switcher=(type,options,cur)=>'<div class="seg '+(type==='mode'?'layout':'')+'">'+options.map(([n,ic],i)=>'<button data-'+type+'="'+i+'" '+(type==='metric'&&unmetered(R.a)&&i!==1?'disabled ':'')+'aria-label="'+n+'" title="'+n+'" class="'+active(cur===i)+'" aria-pressed="'+(cur===i)+'">'+(ic?icon(ic):n)+'</button>').join('')+'</div>';
const linkKey=k=>k.i<0?'data-act="distribution"':'data-group="'+R.kind+','+k.i+'"';
const manyModels=()=>R.kind==='model'&&R.keys.length>4;
const distributionLabel=()=>R.kind==='model'&&R.period==='month'?'按月查看':'查看全部';
function charts(){
 let cap=(R.kind==='bot'?'Bot ':labels[R.kind])+'分布 <small class="shareBasis">'+(costMode()?'费用':st.metric?'请求':'Token')+' 占比</small>',group=R.kind==='bot'?'个分组':'个'+(R.kind==='route'?'途径':labels[R.kind]);
 const title=R.period==='fixed'?(costMode()?'费用趋势':st.metric?'请求趋势':'用量趋势'):(R.period==='month'?'每月':R.period==='day'?'每日':'每周')+(costMode()?'费用':st.metric?'请求':'用量');
 return '<div class="split'+(manyModels()?' manyModels':'')+'"><section class="panel trend"><div class="hd"><h2>'+title+'</h2><div class="group">'+switcher('metric',metrics,st.metric)+'<i class="sep"></i>'+switcher('mode',[['柱状图','bars'],['折线图','curve']],st.mode)+'</div></div><div class="legend">'+R.keys.map((k,j)=>'<button data-series="'+j+'" '+linkKey(k)+' title="查看'+esc(k.name)+'">'+dot(k.c)+'<span>'+entityLabel(R.kind,k.name)+'</span></button>').join('')+'</div><div class="plot" id="plot"></div></section><section class="panel share"><div class="hd"><h2>'+cap+'</h2><button class="textbtn" data-act="distribution">'+distributionLabel()+' '+icon('next')+'</button></div>'+(R.a.n?donut(group)+'<div class="ranking">'+R.keys.map((k,j)=>rank(k,j)).join('')+'</div>':none())+'</section></div>';
}
function rank(k,j){
 const g=k.g;
 const value=unmetered(g)&&st.metric!==1?full(g.n)+' 次请求':costMode()?totalCost(g,true):st.metric===1?full(k.v):tokenLabel(g,true);
 const pctLabel=st.metric!==1&&unmetered(g)||costMode()&&!g.priced?'—':pct(k.v,R.a[R.metric]);
 const title=esc(k.name)+' · '+tokenSummary(g)+' · '+full(g.n)+' 次请求 · '+totalCost(g)+' · '+costSub(g);
 return '<button '+(j===undefined?'':'data-series="'+j+'" ')+'class="rank '+(!costMode()?'showPrice':'')+'" '+linkKey(k)+' title="'+title+'">'+dot(k.c)+'<span class="who">'+entityLabel(R.kind,k.name)+'</span><span class="num">'+value+'</span>'+(!costMode()?'<span class="inlineCost">'+totalCost(g,true)+'</span>':'')+'<span class="pct">'+pctLabel+'</span></button>';
}
// A month may contain both metered calls and Cursor requests for a single model.
function inBucket(b,k,counts){
 if(k.i!==-1)return counts[k.name]||0;
 const total=counts===b.counts?b.count:b.only;
 return total-R.keys.slice(0,3).reduce((n,j)=>n+(counts[j.name]||0),0);
}
function onlyInBucket(b,k){
 const n=inBucket(b,k,b.requestCounts);
 return n>0&&n===inBucket(b,k,b.counts);
}
function priceAt(b,k){
 const counted=inBucket(b,k,b.counts);
 const absent=k.i===-1?b.missing-R.keys.slice(0,3).reduce((n,j)=>n+(b.gaps[j.name]||0),0):b.gaps[k.name]||0;
 return counted===0?'—':absent===counted?'未计价':dollarsFor(binValue(b,k))+(absent?'+':'')
}

function donut(group){
 let total=R.a[R.metric],start=0,path=R.a[R.metric]?'':'<circle cx="82" cy="82" r="65" fill="none" stroke="var(--soft)" stroke-width="15"/>',non=R.keys.filter(k=>k.v).length;
 for(let [j,k] of R.keys.entries()){
  if(!k.v)continue;
  let arc=k.v/total*2*Math.PI*65,gap=non===1?0:Math.min(3.8,arc*.3),len=arc-gap;
  path+='<circle class="slice" data-series="'+j+'" '+linkKey(k)+' data-slice="'+j+'" cx="82" cy="82" r="65" transform="rotate(-90 82 82)" stroke="'+k.c+'" stroke-width="15" fill="none" stroke-dasharray="'+len+' '+(2*Math.PI*65-len)+'" stroke-dashoffset="-'+(start+gap/2)+'"/>';
  start+=arc
 }
 return '<div class="diagram"><svg viewBox="0 0 164 164" role="img" aria-label="用量分布">'+path+'</svg><div class="center"><b>'+R.list.length+'</b><span>'+group+'</span></div></div>';
}
function binValue(b,k){return k.i>=0?b.values[k.name]||0:b.total-R.keys.slice(0,3).reduce((t,o)=>t+(b.values[o.name]||0),0)}
const binTotal=b=>st.metric!==1&&b.only&&b.only===b.count?full(b.only)+' 次请求 · 未记录'+(costMode()?'费用':' Token'):costMode()?(b.missing&&b.missing===b.count?'未计价':dollarsFor(b.total)+(b.missing?'+':'')):metricText(b.total)+(b.only&&st.metric===0?' +':'');
function binLabel(b,k){
 const n=inBucket(b,k,b.requestCounts);
 if(st.metric!==1&&n&&n===inBucket(b,k,b.counts))return full(n)+' 次请求';
 return costMode()?priceAt(b,k):full(binValue(b,k))+(n&&st.metric===0?'+':'');
}
const num=n=>Math.round(n*100)/100;
function bucketLabel([start,end]){
 if(R.period!=='fixed')return daySpan(start,end);
 return md(start)+' '+hm(start)+' – '+(hm(end)==='00:00'?'24:00':hm(end));
}
function intervalTitle(b){
 if(R.period!=='fixed')return daySpan(b.start,b.end);
 if(R.secs===day)return md(b.start);
 const stop=Math.min(b.end,H.at);
 return md(b.start)+' · '+hm(b.start)+' – '+(stop===b.end&&hm(stop)==='00:00'?'24:00':hm(stop));
}
function drawChart(){
 const el=$('#plot');if(!el)return;
 if(!R.a.n){el.innerHTML=none();return}
 if(costMode()&&!R.a.priced){el.innerHTML=none('当前请求均未计价')+'<button class="ctrl" data-act="costs">设置单价</button>';return}
 const w=el.clientWidth,h=el.clientHeight,n=R.bins.length,left=costMode()?(w<480?54:65):w<480?38:48,right=5,top=15,base=h-34,step=(w-left-right)/n;
 if(w<120||h<75)return;
 const bw=Math.max(2,Math.min(40,step*(w<520?.7:.65))),peak=Math.max(1,...R.bins.map(b=>st.mode?Math.max(0,...R.keys.map(k=>binValue(b,k))):b.total));
 let power=10**Math.floor(Math.log10(peak/4)),gap=power*([1,1.2,1.5,2,2.5,3,3.5,4,5,6,7,8,9,10].find(e=>e*power*4>=peak)||10);
 gap=Math.max(1,Math.ceil(gap));const y=v=>num(base-v/(4*gap)*(base-top)),x=i=>num(left+step*(i+.5));
 let body='',lines='',hits='',defs='';
 for(let j=0;j<=4;j++){
  let yy=y(j*gap);
  lines+='<line x1="'+left+'" x2="'+(w-right)+'" y1="'+yy+'" y2="'+yy+'" stroke="var(--grid)" '+(j?'stroke-dasharray="3 4"':'')+'/><text x="'+(left-8)+'" y="'+(yy+4)+'" text-anchor="end">'+(costMode()?axisUSD(gap*j):short(gap*j,2))+'</text>';
 }
 if(!st.mode)R.keys.forEach((k,j)=>{
  defs+='<linearGradient id="column'+j+'" x1="0" x2="0" y1="0" y2="1">'+
   '<stop stop-color="color-mix(in srgb,'+k.c+' 90%,white)"/><stop offset="1" stop-color="'+k.c+'"/></linearGradient>';
 });
 const calendar=R.period!=='fixed';
 const skip=calendar?Math.max(1,Math.ceil((R.period==='month'?56:44)/step)):R.days===1?Math.max(1,Math.ceil(n/(w<480?5:9))):R.days===2?(w<480?6:4):R.days<=7?day/R.secs*(w<390&&R.days>5?2:1):R.days<=14?(w<600?6:4):(w<480?7:w<700?5:3);
 for(let [i,b] of R.bins.entries()){
  let xx=x(i),t=b.start;
  if(calendar){
   if(i===0||i===n-1||i%skip===0&&n-1-i>=skip){
    const label=R.period==='month'?date(t).slice(0,7).replace('-','/'):md(t);
    const tx=Math.min(w-(R.period==='month'?25:18),Math.max(left+10,xx));
    lines+='<text x="'+tx+'" y="'+(base+23)+'" text-anchor="middle">'+label+'</text>';
   }
  }else if(i%skip===0){
   let label=R.days===1?hm(t):R.days===2?(hm(t)==='00:00'?md(t):hm(t)):md(t),tx=R.days>=3&&R.days<=14?Math.min(w-20,x(i)+(day/R.secs-1)*step*.5):xx;
   if(tx<w-13)lines+='<text x="'+tx+'" y="'+(base+23)+'" text-anchor="middle">'+label+'</text>'
  }
  if(!st.mode&&b.total>0){
   let yy=y(b.total),height=Math.max(base-yy,1),l=num(xx-bw/2),r=num(xx+bw/2),radius=num(Math.min(bw/4,height/2,4)),key='bar'+i;
   yy=base-height;defs+='<clipPath id="'+key+'"><path d="M'+l+' '+base+'V'+num(yy+radius)+'Q'+l+' '+yy+' '+num(l+radius)+' '+yy+'H'+num(r-radius)+'Q'+r+' '+yy+' '+r+' '+num(yy+radius)+'V'+base+'Z"/></clipPath>';
   let stack=0;
   body+='<g clip-path="url(#'+key+')">';
   for(let [index,k] of R.keys.entries()){
    let value=binValue(b,k);if(!value)continue;
    let bottom=y(stack);stack+=value;
    let up=Math.min(base-1,y(stack));
    body+='<rect x="'+l+'" y="'+up+'" width="'+num(r-l)+'" height="'+num(bottom-up+.4)+'" fill="url(#column'+index+')" data-series="'+index+'"/>'
   }
   body+='</g>';
  }
  if(t<=H.at)hits+='<rect class="hit" role="button" tabindex="0" aria-label="'+intervalTitle(b)+'，'+binTotal(b)+'，查看明细" data-bin="'+i+'" x="'+(xx-step/2)+'" width="'+step+'" y="0" height="'+(base+9)+'"/>';
 }
 if(st.mode){
  const dense=manyModels()||R.a.only>0&&st.metric!==1;
  for(let [j,k] of R.keys.entries()){
   let d='',dots='',prev;
   for(const [i,b] of R.bins.entries()){
    if(b.start>H.at)break;
    // Leave gaps between runs of activity instead of stacking inactive models at zero.
    if(dense&&(!inBucket(b,k,b.counts)||st.metric!==1&&onlyInBucket(b,k)||costMode()&&priceAt(b,k)==='未计价')){prev=null;continue}
    const px=x(i),py=y(binValue(b,k));
    if(prev){
     const m=(prev.x+px)/2;
     d+='C'+m+' '+prev.y+' '+m+' '+py+' '+px+' '+py;
    }else d+='M'+px+' '+py;
    prev={x:px,y:py};
    dots+='<circle cx="'+px+'" cy="'+py+'" r="'+(dense?3.3:2.6)+'" fill="'+k.c+'" stroke="var(--paper)" stroke-width="1"/>';
   }
   if(!d)continue;
   body+='<g data-series="'+j+'">';
   if(!dense){
    defs+='<linearGradient id="wash'+j+'" x1="0" x2="0" y1="0" y2="1"><stop stop-color="'+k.c+'" stop-opacity=".14"/><stop offset="1" stop-color="'+k.c+'" stop-opacity="0"/></linearGradient>';
    body+='<path d="'+d+'L'+prev.x+' '+base+'H'+x(0)+'Z" fill="url(#wash'+j+')"/>';
   }
   body+='<path d="'+d+'" fill="none" stroke="'+k.c+'" stroke-width="2.5" stroke-linecap="round"/>'+dots+'</g>';
  }
 }
 el.innerHTML='<svg role="group" class="chart" aria-label="用量趋势，选择时间段查看请求" viewBox="0 0 '+w+' '+h+'"><defs>'+defs+'</defs>'+lines+'<rect id="mark" fill="var(--purple-bg)" y="4" x="0" width="'+step+'" height="'+(base-3)+'" rx="4" opacity="0"/>'+body+hits+'</svg>';
}
function mix(){
 const a=R.a,items=[['新输入',a.i,colors[0]],['缓存读取',a.c,colors[1]],['缓存写入',a.w,colors[3]],['输出',a.o,colors[2]]];
 const rail=items.filter(k=>k[1]).map(k=>'<i style="width:'+k[1]*100/a.t+'%;background:'+k[2]+'"></i>').join('');
 return '<section class="panel acctPanel"><div class="hd"><h2>Token 构成</h2><span class="muted">'+full(a.t)+' Token</span></div><div class="tokenMix">'+rail+'</div>'+items.map(([name,v,c])=>'<div class="part">'+dot(c)+name+'<b>'+full(v)+'</b><span>'+pct(v,a.t)+'</span></div>').join('')+'</section>';
}
function agentPanel(){
 const one=R.agentList.length===1,v=R.metric,all=R.a[v];
 if(unmetered(R.a)){
  const active=R.dayList.filter(g=>g.n).length;
  const chips=R.by.model.map((g,i)=>({g,i})).filter(x=>x.g.n).sort((a,b)=>b.g.n-a.g.n);
  return '<section class="panel acctPanel"><div class="hd"><h2>Cursor 请求</h2><span class="muted">'+active+' 天活跃 · '+full(R.sessions)+' 个会话</span></div><div class="accounts">'+
    chips.slice(0,4).map(({i,g})=>'<button class="account" data-drill="model,'+i+'" style="--c:'+palette.model[i]+'"><span class="accIcon">'+icon('box')+'</span><span><b>'+modelLabel(models[i])+'</b><small>最近 '+md(g.last)+' '+hm(g.last)+'</small></span><span class="track"><i style="width:'+100*g.n/R.a.n+'%"></i></span><span class="tot"><b>'+full(g.n)+' 次</b><small>'+pct(g.n,R.a.n)+'</small></span></button>').join('')+'</div></section>';
 }
 if(!costMode()&&one&&R.sourceList.length===1)return mix();
 const rows=(one?R.sourceList:R.agentList).slice(0,4).map(({i,g,c,name},j)=>
 '<button class="account" '+(one?'data-drill="source,':'data-browse="')+i+'" style="--c:'+c+'" title="'+esc(name)+' · '+tokenSummary(g)+' · '+full(g.n)+' 次请求"><span class="accIcon">'+pad(j+1)+'</span><span><b>'+esc(name)+'</b><small>'+(st.metric?tokenSummary(g,true):full(g.n)+' 次请求')+'</small></span><span class="track"><i style="width:'+(all?g[v]/all*100:0)+'%"></i></span><span class="tot"><b>'+(costMode()?totalCost(g,true):st.metric?full(g.n):tokenLabel(g,true))+'</b><small>'+(st.metric!==1&&unmetered(g)||costMode()&&!g.priced?'—':pct(g[v],all))+'</small></span></button>').join('');
 return '<section class="panel acctPanel"><div class="hd"><h2>'+(one?'来源':'Agent')+' 排行</h2><button class="textbtn" data-nav="1">来源分析 '+icon('go')+'</button></div>'+(rows?'<div class="accounts">'+rows+'</div>':none())+'</section>';
}
function spark(k){
 if(st.metric!==1&&unmetered(k.g)||costMode()&&!k.g.priced)return '<span class="muted">—</span>';
 const data=R.bins.filter(b=>b.start<=H.at).map(b=>b.values[k.name]||0),peak=Math.max(1,...data),n=data.length;
 const points=data.map((v,i)=>num(i*92/Math.max(n-1,1))+','+num(24-21*v/peak)).join(' ');
 return '<svg class="spark" viewBox="-2 0 96 28" style="color:'+k.c+'" aria-hidden="true"><polygon fill="currentColor" opacity=".12" points="0,26 '+points+' 92,26"/><polyline fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.65" points="'+points+'"/>'+(n===1?'<circle cx="0" cy="3" fill="currentColor" r="2"/>':'')+'</svg>';
}
// The unassigned group belongs in the denominator, but is never a Bot.
function botCoverage(){
 if(st.bot!=='all'||!R.a.n)return '';
 const rest=R.by.bot[bots.unknown];
 const known={};
 for(const field of ['n','t','usd','priced','only'])known[field]=R.a[field]-rest[field];
 const side=(id,name,g,c)=>{
  const share=st.metric!==1&&unmetered(g)||costMode()&&!g.priced?'—':pct(g[R.metric],R.a[R.metric]);
  const value=unmetered(g)?full(g.n)+' 次请求':costMode()?totalCost(g,true):metricText(g[R.metric],true);
  return '<button data-bot="'+id+'" '+(!g.n?'disabled':'')+' title="筛选'+name+'的请求">'+dot(c)+name+'<b>'+value+'</b><small>'+share+'</small></button>';
 };
 const width=R.a[R.metric]?100*known[R.metric]/R.a[R.metric]:0;
 return '<div class="botCoverage">'+side('assigned','已归属',known,'var(--violet)')+
  '<div class="botBar" aria-hidden="true" '+(!R.a[R.metric]?'hidden':'')+'><i class="'+(width>0&&width<100?'splitBar':'')+'" style="width:'+width+'%"></i></div>'+
  side(bots.unknown,'未归属',rest,'var(--bot-unknown)')+
  (rest.n?'<p>未归属包括普通会话和无法确认所属 Bot 的请求。</p>':'')+'</div>';
}
function idleBots(){
 if(!['assigned','all'].includes(st.bot))return '';
 const idle=bots.names.slice(0,bots.unknown).filter((_,i)=>!R.by.bot[i].n);
 return idle.length?'<details class="idleBots"><summary>'+idle.length+' 个 Bot 在当前筛选下暂无请求</summary><p>'+idle.map(esc).join('、')+'</p></details>':'';
}
function comparison(){
 const isModel=R.kind==='model',sort=st.agSort||R.metric,dir=st.agSort?st.agDir:-1;
 const isBot=R.kind==='bot';
 const fields=[['',labels[R.kind]],['',costMode()?'费用趋势':st.metric?'请求趋势':'Token 趋势'],['t','Token 总量'],['n','请求次数'],['usd','预估费用'],['avg','单次 Token'],['cache','缓存命中率'],['first','平均首字'],['speed','输出速度'],['o','输出'],['fail','失败'],['','']];
 const headers=fields.map(([key,label],j)=>'<th class="'+(j<2?'left':'')+'">'+(key?'<button data-order="'+key+'" class="'+(sort===key?'sorted':'')+'">'+label+icon(sort!==key?'sort':dir===1?'asc':'desc')+'</button>':label)+'</th>').join('');
 const value=g=>sort!=='n'&&unmetered(g)||sort==='usd'&&!g.priced?NaN:sort==='avg'?perCall(g):sort==='cache'?g.c/(g.c+g.i+g.w):sort==='first'?g.f/g.fc:sort==='speed'?speedValue(g.speed):g[sort];
 const ordered=R.list.slice().sort(({g:a},{g:b})=>{
   const x=value(a),y=value(b);
   return !isFinite(x)||!isFinite(y)?Number(isFinite(y))-Number(isFinite(x)):dir*(x-y)
 });
 const main=R.a[R.metric];
 const rows=ordered.map(k=>{
  const g=k.g,id=R.kind+','+k.i;
  const provider=isModel?providerName(k.name):'';
  const item=R.kind==='source'?sourceHTML(k.i):'<span class="srcLabel">'+esc(k.name)+'</span>'+
   (provider?'<small class="agentSub">'+provider+'</small>':'');
  const volume=(t)=>t==='t'&&unmetered(g)?'<td>—</td>':'<td title="'+full(g[t])+(t==='n'?' 次':' Token')+'"><strong>'+(t==='n'?full(g[t]):tokenLabel(g,true))+'</strong>'+(t===R.metric?'<small class="ratio">'+pct(g[t],main)+'</small>':'')+'</td>';
  return '<tr><td class="left"><button class="byName" data-group="'+id+'" title="筛选 '+esc(k.name)+'">'+(provider?providerMark(k.name):dot(k.c))+'<span>'+item+'</span></button></td><td>'+spark(k)+'</td>'+volume('t')+volume('n')+costCell(g)+'<td>'+(unmetered(g)?'—':full(Math.round(perCall(g))))+'</td><td>'+pct(g.c,g.i+g.c+g.w,2)+'</td><td title="'+full(g.fc)+' 次计时">'+elapsed(g.f/g.fc)+'</td>'+speedCell(g.speed)+'<td title="'+(unmetered(g)?'—':full(g.o))+'">'+(unmetered(g)?'—':short(g.o))+'</td><td class="'+(g.fail?'hasFail':'')+'">'+(unmetered(g)?'—':full(g.fail))+'</td><td><div class="actions"><button class="expand" aria-expanded="false" data-expand>更多指标 '+icon('down')+'</button><button data-cross="'+id+'">'+(isModel?'看来源':'看模型')+'</button><button data-drill="'+id+'">明细 '+icon('next')+'</button></div></td></tr>';
 }).join('');
 const title=isBot?'Bot 排行':labels[R.kind]+'用量';
 const tabs=isModel||isBot?'':switcher('split',[['来源'],['Agent'],['记录方式']],st.split);
 const choose=(['model','source','bot'].includes(R.kind)&&sets[R.kind].length>1)?'<button data-choose="'+R.kind+'" class="compareBtn">'+icon('compare')+(st[R.kind]==='multi'?'编辑对比':'多选对比')+'</button>':'';
 const count=isBot?full(ordered.filter(k=>k.i!==bots.unknown).length)+' 个活跃 Bot':full(ordered.length)+' 个'+(R.kind==='route'?'途径':labels[R.kind]);
 const summary='<span class="muted">'+count+' · '+tokenSummary(R.a,true)+' · '+full(R.a.n)+' 次请求</span>';
 const table=rows?'<div class="scroll"><table><thead><tr>'+headers+'</tr></thead><tbody>'+rows+'</tbody></table></div>':none();
 return '<section class="panel tablepanel compare'+(isBot?' botTable':'')+'"><div class="hd"><div class="group"><h2>'+title+'</h2>'+summary+costButton()+choose+'</div><div class="group">'+tabs+switcher('metric',metrics,st.metric)+'</div></div>'+
  (isBot?botCoverage():'')+table+(isBot?idleBots():'')+'</section>';
}

const week=['周一','周二','周三','周四','周五','周六','周日'];
const heatColors=Array.from({length:6},(_,i)=>'var(--heat-'+i+')');
const heatTint=(v,high)=>heatColors[v?Math.ceil(Math.sqrt(v/high)*5):0];
const heatScale=()=>'<div class="scale">少'+heatColors.map(c=>'<i style="background:'+c+'"></i>').join('')+'多</div>';
const narrowCalendar=matchMedia('(max-width:660px)');
function dayValue(g,t){
 if(t>H.at)return '尚未采集';
 if(!g.n)return N&&t+day<=T[N-1]?'无可用记录':'无请求';
 return unmetered(g)?full(g.n)+' 次请求':costMode()?totalCost(g):metricText(g[R.metric])+(st.metric===0&&g.only?' +':'');
}
function calendarGrid(){
 const {columns,strips}=calendarLayout(R.start,R.end,narrowCalendar.matches?27:53);
 const high=Math.max(...R.dayList.map(g=>g[R.metric]));
 const active=R.dayList.findLastIndex(g=>g.n);
 const labels=week.map((name,i)=>i%2?'':'<span class="weekday" style="grid-row:'+(i+2)+'">'+name+'</span>').join('');
 return strips.map(({months,cells})=>{
  const axis=months.map(({column,month})=>'<span class="month" style="grid-column:'+(column+2)+' / span 3">'+month+'月</span>').join('');
  const body=cells.map(({i,t,column,row})=>{
   const g=R.dayList[i],v=g[R.metric];
   const state=t>H.at?'future':st.metric!==1&&unmetered(g)?'noPrice':costMode()&&g.n&&!g.priced?'noPrice':g.n&&!v?'zero':'';
   const label=date(t)+' '+week[row]+'，'+dayValue(g,t);
   return '<button class="cell '+state+'" data-heat-day="'+t+'" data-value="'+v+'" data-count="'+g.n+
    '" tabindex="'+(i===(active<0?R.days-1:active)?0:-1)+'" aria-label="'+label+
    '" style="grid-area:'+(row+2)+' / '+(column+2)+';--tint:'+heatTint(v,high)+'"></button>';
  }).join('');
  return '<div class="calendarStrip" style="--weeks:'+columns+'">'+labels+axis+body+'</div>';
 }).join('');
}
function calendarPanel(){
 const active=R.dayList.filter(g=>g.n).length;
 const peak=R.dayList.reduce((best,g,i)=>g[R.metric]>R.dayList[best][R.metric]?i:best,0);
 const high=R.dayList[peak][R.metric];
 const summary=high?' · 峰值 <b>'+md(R.start+peak*day)+'</b> '+(costMode()?totalCost(R.dayList[peak],true):metricText(high,true)):'';
 return '<section class="panel heatPanel annual"><div class="hd"><div class="group"><h2>调用热力图</h2><span class="muted">按日 · '+metrics[st.metric][0]+'</span></div>'+
  '<span class="muted">'+daySpan(R.start,R.end)+'</span></div>'+
  '<div class="calendarGrid" role="group" aria-label="每日用量，使用方向键选择日期，按回车查看请求">'+calendarGrid()+'</div>'+
  '<div class="calendarFoot"><span>活跃 <b>'+active+'</b> / '+R.days+' 天'+summary+'</span>'+heatScale()+'</div></section>';
}
narrowCalendar.addEventListener('change',()=>{
 const grid=$('.calendarGrid');
 if(grid&&R?.calendar)grid.innerHTML=calendarGrid();
});
// No hourly heatmap for a selection that includes whole-day totals.
function dailyPanel(){
 const max=Math.max(1,...R.dayList.map(g=>g[R.metric]));
 const bars=R.dayList.map((g,i)=>{
  const t=R.start+i*day,v=g[R.metric];
  return '<button class="account" data-day="'+(i+st.from)+'" '+(g.n?'':'disabled')+'><span>'+md(t)+'</span><span class="track"><i style="width:'+v/max*100+'%"></i></span><span>'+(!g.n&&t<=H.at?'无记录':dayValue(g,t))+'</span></button>';
 }).join('');
 return '<section class="panel"><div class="hd"><h2>每日合计</h2><span class="muted">按日 · '+metrics[st.metric][0]+'</span></div><div class="dailyBars">'+bars+'</div></section>';
}
function heatName(row){return R.days<=7?md(R.start+row*day):week[row]}
function heatPanel(){
 if(R.a.daily)return dailyPanel();
 const high=Math.max(1,...R.heat.flat());
 let peak='';
 if(R.days<5&&R.a[R.metric]){
  const ix=R.heat.flat().indexOf(high),h=ix%24;
  peak='<div class="peak"><div><small>高峰时段</small><b>'+(R.days>1?md(R.start+Math.floor(ix/24)*day)+' ':'')+pad(h)+':00 – '+pad(h+1)+':00</b></div><div><small>占当前用量 '+pct(high,R.a[R.metric])+'</small><b class="value">'+metricText(high,true)+'</b></div></div>';
 }
 const cells=R.heat.map((row,j)=>'<span class="axis">'+heatName(j)+'</span>'+row.map((v,i)=>'<button class="cell '+(costMode()&&R.heatMissing[j][i]===R.heatCount[j][i]&&R.heatCount[j][i]?'noPrice ':'')+(R.days<=7&&R.start+j*day+i*hr>H.at?'future':'')+'" data-cell="'+j+','+i+'" style="--tint:'+heatTint(v,high)+'" aria-label="'+heatName(j)+' '+i+' 点，'+heatText(j,i)+'"></button>').join('')).join('');
 let axes='<span></span>'+Array.from({length:8},(_,i)=>'<span class="axis ax">'+pad(i*3)+'</span>').join('');
 return '<section class="panel heatPanel"><div class="hd"><h2>调用热力图</h2><span class="muted">'+(R.days<=7?'按小时':'按星期和小时累计')+' · '+(metrics[st.metric][0])+'</span></div>'+peak+'<div class="heat '+(R.days<5?'compact':'')+'">'+cells+axes+'</div>'+heatScale()+'</section>';
}
function daily(){
 const measured=(g,v)=>unmetered(g)?'—':full(v);
 let rows=R.dayList.map((g,i)=>R.start+i*day>H.at?'<tr><td class="left">'+date(R.start+i*day)+'</td><td colspan="11" class="muted">尚未采集</td></tr>': '<tr><td class="left">'+date(R.start+i*day)+'</td><td>'+full(g.n)+'</td>'+costCell(g)+'<td>'+measured(g,g.i)+'</td><td>'+measured(g,g.c)+'</td><td>'+measured(g,g.w)+'</td><td>'+measured(g,g.o)+'</td><td><strong>'+measured(g,g.t)+'</strong></td><td>'+pct(g.c,g.c+g.i+g.w,2)+'</td><td>'+elapsed(g.f/g.fc)+'</td>'+speedCell(g.speed)+'<td><button data-day="'+(i+st.from)+'">明细 '+icon('next')+'</button></td></tr>').reverse().join('');
 return '<section class="panel tablepanel daily"><div class="hd"><h2>每日用量</h2><span class="muted">含缓存 · 北京时间</span></div><div class="scroll"><table><thead><tr><th class="left">日期</th><th>请求数</th><th>预估费用</th><th>新输入</th><th>缓存读取</th><th>缓存写入</th><th>输出</th><th>Token 总量</th><th>命中率</th><th>平均首字</th><th>输出速度</th><th></th></tr></thead><tbody>'+rows+'</tbody></table></div></section>'
}
const pageSize=25;
const COLS=[['time','时间'],['','来源 / Agent'],['','模型'],['total','Token 总量'],['usd','预估费用'],['input','新输入'],['cache','缓存读写'],['out','输出'],['first','首字耗时'],['duration','总耗时'],['speed','输出速度'],['','状态']];
function sortRows(){
 if(st.sort==='speed'){
  // Compute once per visible request, not for every pair in the sort.
  const values=new Float64Array(N);
  for(const i of R.ids)values[i]=speedValue(requestSpeed(i));
  R.ids.sort((a,b)=>Number.isNaN(values[a])-Number.isNaN(values[b])||st.dir*(values[a]-values[b])||0);
  return
 }
 const fn={time:i=>T[i],total:tok,usd:i=>P[i],input:i=>I[i],out:i=>O[i],cache:i=>C[i]+W[i],first:i=>F[i],duration:i=>L[i]}[st.sort];
 if(st.sort==='time'){if(st.dir===1)R.ids.reverse()}else R.ids.sort((a,b)=>requestOnly(dim(a))!==requestOnly(dim(b))?Number(requestOnly(dim(a)))-Number(requestOnly(dim(b))):st.sort==='usd'&&(P[a]===NA||P[b]===NA)?Number(P[a]===NA)-Number(P[b]===NA):st.dir*(fn(a)-fn(b)));
}
function details(){
 sortRows();
 const cols=COLS.slice();
 if(bots.enabled)cols.splice(1,0,['','Bot']);
 const titles=cols.map(([k,s],j)=>'<th class="'+(j<(bots.enabled?4:3)?'left':'')+'">'+(k?'<button data-sort="'+k+'" class="'+(st.sort===k?'sorted':'')+'">'+s+icon(k!==st.sort?'sort':st.dir===1?'asc':'desc')+'</button>':s)+'</th>').join('');
 const control='<button class="ctrl" data-menu="status">'+(st.status==='all'?'全部状态':st.status)+icon('down','chev')+'</button>';
 const onlySummary=R.a.only&&R.a.only===R.a.n;
 const breakdown=onlySummary?'仅请求 · '+full(R.sessions)+' 个会话':R.a.daily?'含 '+full(R.a.daily)+' 次日汇总补录 · 共 '+full(R.ids.length)+' 行':R.a.fail+' 次失败 · '+R.a.can+' 次取消';
 return '<section class="panel tablepanel"><div class="hd"><div class="group"><h2>'+full(R.a.n)+' 条请求</h2><span class="muted">'+(onlySummary?breakdown:short(R.a.t)+' Token · '+breakdown+(R.a.only?' · '+full(R.a.only)+' 条仅请求':''))+'</span>'+(onlySummary?'':costButton())+'</div>'+control+'</div>'+(R.ids.length?'<div class="scroll"><table><thead><tr>'+titles+'</tr></thead><tbody id="rows">'+rowHTML()+'</tbody></table></div><div class="pages">'+pager()+'</div>':none())+'</section>'
}
function rowHTML(){
 return R.ids.slice(st.page*pageSize,st.page*pageSize+pageSize).map(r=>{
  const d=dim(r),[s,m,,state]=d,count=dailyCount(d),only=requestOnly(d);
  const slot=bots.byDim[D[r]],label=esc(bots.names[slot]);
  const botCell=!bots.enabled?'':count||only?'<td class="left muted">—</td>':'<td class="left">'+dot(palette.bot[slot])+'<span class="srcLabel" title="'+label+'">'+label+'</span></td>';
  const when=count?date(T[r])+'<small class="ratio">日汇总 · '+full(count)+' 次</small>':stamp(T[r]);
  const status=only?'<span class="muted" title="只记录了请求，结果未知">仅请求</span>':count?'<span class="muted">成功 '+full(d[7])+' 次</span>':'<span class="'+(state==='失败'?'fail':state==='取消'?'muted':'normal')+'">'+esc(state)+'</span>';
  const fields=only?'<td class="muted">—</td>'.repeat(8):'<td><strong>'+full(tok(r))+'</strong></td><td class="costCell">'+precisePrice(P[r])+'</td><td>'+full(I[r])+'</td><td>'+full(C[r]+W[r])+'</td><td>'+full(O[r])+'</td><td>'+elapsed(F[r])+'</td><td>'+elapsed(L[r])+'</td>'+speedCell(requestSpeed(r));
  return '<tr data-open="'+r+'"><td class="left"><button data-open="'+r+'" title="'+(count?'展开 CC Switch 日汇总':'展开请求')+'">'+when+'</button></td>'+botCell+'<td class="left">'+sourceHTML(s)+'</td><td class="left">'+(providerMark(m)||dot(modelColors[m]))+esc(m)+'</td>'+fields+'<td>'+status+'</td></tr>';
 }).join('')
}
function pager(){
 const pages=Math.ceil(R.ids.length/pageSize),cur=st.page;
 return '<span>'+full(cur*pageSize+1)+' – '+full(Math.min((cur+1)*pageSize,R.ids.length))+' 条</span><div class="group"><button class="ctrl" aria-label="上一页" data-page="'+(cur-1)+'" '+(!cur?'disabled':'')+'>'+icon('back')+'</button><span>'+full(cur+1)+' / '+full(pages)+'</span><button class="ctrl" aria-label="下一页" data-page="'+(cur+1)+'" '+(cur===pages-1?'disabled':'')+'>'+icon('next')+'</button></div>'
}
function dialogue(title,body){
 hideTip();hidePop();
 let d=$('#modal');d.innerHTML='<div class="hd"><h2 id="dialogTitle">'+title+'</h2><button class="square" data-act="close" aria-label="关闭">'+icon('close')+'</button></div>'+body;
 if(!d.open)d.showModal();d.scrollTop=0;
}
function request(r){
 const d=dim(r),[s,m,e,status,route]=d,count=dailyCount(d);
 const only=requestOnly(d);
 const onlySession=only&&S[r]?[['会话（本次快照）','#'+S[r]]]:[];
 const pairs=[['预估费用',only?'—':precisePrice(P[r])+(origins[r]?' · '+SWE_SOURCE[origins[r]]:'')],['Agent',H.agents[s]],
  ...onlySession,
  ...(bots.enabled&&!count&&!only?[['Bot',bots.names[bots.byDim[D[r]]]]]:[]),
  count?['日期',date(T[r])]:['时间',date(T[r])+' '+stamp(T[r]).slice(6)],
  ['来源',H.sources[s]+' · '+route],['模型',m+(e?' · '+e:'')],...(providerName(m)?[['模型厂商',providerName(m)]]:[]),
  ...(count?[['请求次数',full(count)],['成功次数',full(d[7])]]:[['请求状态',only?'—':status]]),
  ...(only?[]:[['新输入',full(I[r])],['缓存读取',full(C[r])],['缓存写入',full(W[r])],['输出',full(O[r])],['缓存命中率',pct(C[r],C[r]+W[r]+I[r],2)]])];
 if(!count){
  const speed=requestSpeed(r);
  pairs.push(['首字耗时 / 总耗时',elapsed(F[r])+' / '+elapsed(L[r])],['输出速度',rateLabel(speed)+(speedBasis(speed)?' · '+speedBasis(speed):'')]);
 }
 const summary=only?'<b>仅请求</b><br>本机记录了请求时间和所选模型，未提供执行结果、Token、费用或计时。':
  '<b>'+full(tok(r))+' Token</b>'+(count?'<br>按当日模型用量补录，缺少逐次请求明细。':'');
 dialogue(count?'CC Switch 日汇总':'请求详情','<div class="infobox">'+summary+'</div>'+pairs.map(([k,v])=>'<div class="row"><span>'+k+'</span><b>'+(k==='模型厂商'?providerMark(m):'')+esc(v)+'</b></div>').join('')+'<button class="ctrl main" data-pair="'+s+','+modelIDs[m]+'">筛选同来源和模型的请求</button>')
}
function info(){
 const additional=H.orca?'本次另合并了 '+H.orca+' 个 Orca 托管的 Devin 会话库，按账号编号末六位区分。Devin Local 是默认目录，可能包含使用系统登录的 Orca 会话。':'';
 const source=live?'只读取已授权的本地来源，'+syncLabel()+'。点击「管理本地来源」可更改授权。刷新频率和状态栏可在 Orca「设置 → 插件 → Token Atlas」中调整。</p><p>近一年指含今天在内的 365 个北京时间自然日。首次选择近一年或更早的自定义日期会加载历史记录。平时只刷新今天。查看历史日期时点击刷新，或按住 Shift 点击刷新，可核对已加载的整个时段。'+additional:imported?'正在预览你选择的 CSV。刷新网页即可回到本地快照。':'此文件是离线快照。要查看实时用量，请在标签页的「＋」菜单选择「Token Atlas 用量看板」。'+additional;
 const legacy=routes.includes('Magpie 网关')?'此快照含有网关记录，未计入网关在本地拒绝的请求。':'';
 dialogue('数据来源与更新',(live&&hostState.access?'<button class="ctrl" data-act="readers">'+icon('layers')+'管理本地来源</button>':'')+'<div class="infobox"><b>'+full(requestTotal)+' 次请求 · '+models.length+' 个模型 · '+agents.length+' 个 Agent · '+H.sources.length+' 个来源</b><br>'+date(H.begin)+' 至 '+date(H.at)+' '+stamp(H.at).slice(6)+' · 北京时间</div>'+
  '<h3>如何更新？</h3><p>'+source+'</p>'+
  '<h3>Cursor 统计什么？</h3><p>只计有时间、请求 ID 和模型标记的本机用户请求，按请求 ID 去重。一次用户请求可能触发多次模型调用。消息没有可靠的 Token、费用、耗时和成功状态，这些字段以 — 显示。看板中的 + 提示有未计量的记录，单次 Token 只用有计量的请求计算。</p>'+
  '<h3>Claude Code 早期记录缺失？</h3><p>若本机 CC Switch 保留了日汇总，可在「管理本地来源」勾选「CC Switch 历史补录」并查看「近一年」。仅补昨天及以前的记录，同日同型号已有 Claude Code 用量时保留原明细。汇总按天估价，不推断单次长上下文、会话、Bot 或耗时。</p>'+
  '<h3>如何计算输出速度？</h3><p>'+rateNote+'点击概览中的「输出速度」查看两个口径的分时变化和模型排行。</p>'+
  '<h3>如何查看 Bot 用量？</h3><p>检测到 Orca Bot 后可按 Bot 筛选或对比。每次请求最多归入一个 Bot。普通会话和无法可靠归属的请求计入「未归属」，选择「仅看 Bot」可排除这部分。Agent 表示发起调用的工具。</p>'+
  '<h3>图标代表谁？</h3><p>模型旁的图标表示按型号识别的模型厂商。悬停可看厂商名，也可在模型列表搜索厂商。来源列记录发起调用的工具或账号，实际计费渠道可能不同。无法确认厂商时保留原名。</p>'+
  '<h3>如何查看同一模型的不同来源？</h3><p>在「模型对比」点「看来源」。来源可区分工具、目录或可识别的账号。切换到 Agent 可合并同一工具的多个来源。'+legacy+'</p>'+
  '<h3>怎样计算？</h3><p>Token 总量 = 新输入 + 缓存读取 + 缓存写入 + 输出。命中率按缓存读取占全部输入的比例计算。耗时仅统计有计时的请求。K、M、B 分别表示千、百万、十亿。包含有记录的失败和取消。预估费用按逐次美元价格汇总，缺价时优先使用自定义单价。Devin 本地标准版 SWE-2.1 默认按官方标准价折算，可在费用明细里切换。其余未计价部分不计入。实际扣费和剩余额度以服务商账单为准。</p>'+
  '<h3>隐私</h3><p>离线处理，导出范围与当前筛选一致。采集程序在本机运行，不修改账号配置，不上传用量。导出的 CSV 可能包含 Bot 名称和账号标识末六位，分享前请检查。</p>')
}

document.addEventListener('input',ev=>{
 if(!ev.target.matches('#popover .menuSearch input'))return;
 const q=ev.target.value.trim().toLowerCase();let hits=0;
 $$('#popover button').forEach(b=>{b.hidden=!matchesSearch(b,b.textContent,q);if(!b.hidden)hits++});
 $$('#popover .hr,#popover .menu-title').forEach(x=>x.hidden=!!q);
 $('#popover .emptySearch').hidden=!!hits;$('#popover').scrollTop=0;
});

function calendarBounds(){
 return live?[rangeAnchor()-364,rangeAnchor()]:[0,dayNum(H.at)];
}
function calendar(){
 const [first,last]=calendarBounds(),min=date(asTime(first)),max=date(asTime(last));
 const note=first<0?'超出当前快照的日期会自动加载历史记录。':'';
 dialogue('自定义日期','<p>可选范围为 '+min+' 至 '+max+'，含首尾两天。'+note+'</p><form id="dates"><div class="datepair">'+[st.from,st.to].map(d=>Math.min(last,Math.max(first,d))).map((d,i)=>'<label>'+(i?'结束日期':'起始日期')+'<input type="date" name="d'+i+'" min="'+min+'" max="'+max+'" value="'+date(asTime(d))+'" required></label>').join('')+'</div><p id="dateerr" style="color:var(--bad)"></p><button class="ctrl main" type="submit">应用范围</button></form>')
}
function distribution(){
 const periods=R.kind==='model'&&R.bins.length>1;
 const selector=periods?'<select id="modelPeriod" aria-label="选择统计时段"><option value="">'+(R.period==='month'?'全部月份':'全部时段')+'</option>'+
  R.bins.map((b,i)=>b.count?'<option value="'+i+'">'+intervalTitle(b)+'</option>':'').reverse().join('')+'</select>':'';
 dialogue((R.kind==='bot'?'Bot ':labels[R.kind])+'分布',selector+
  '<p class="periodSummary" aria-live="polite"></p><div class="periodRows ranking"></div>');
 const select=$('#modelPeriod'),summary=$('.periodSummary'),rows=$('.periodRows');
 function showPeriod(){
  const b=select?.value?R.bins[+select.value]:null;
  const items=b?modelsInBin(R.list,b.values):R.list;
  const total=b?binTotal(b):costMode()?totalCost(R.a):metricText(R.a[R.metric]);
  summary.textContent=(R.kind==='model'?items.length+' 个模型 · ':'')+total+(b?'。点击模型查看该时段的请求。':'。选择一项以筛选看板。');
  rows.innerHTML=items.map(k=>{
   if(!b)return rank(k);
   const value=binLabel(b,k);
   const share=st.metric!==1&&onlyInBucket(b,k)||value==='未计价'?'—':pct(binValue(b,k),b.total);
   return '<button class="rank" data-drill="model,'+k.i+'" data-period="'+select.value+'">'+dot(k.c)+
    '<span class="who">'+entityLabel(R.kind,k.name)+'</span><span class="num">'+value+'</span><span class="pct">'+share+'</span></button>';
  }).join('');
  rows.scrollTop=0;
 }
 if(select)select.onchange=showPeriod;
 showPeriod();
}
function hidePop(){$('#popover').innerHTML='';$$('[data-menu][aria-expanded=true]').forEach(e=>e.setAttribute('aria-expanded','false'))}
function menu(el){
 const k=el.dataset.menu,open=el.getAttribute('aria-expanded')==='true';
 hidePop();if(open)return;el.setAttribute('aria-expanded','true');
 const item=(v,name,c,sub='')=>'<button data-'+k+'="'+v+'" class="'+active(st[k]===String(v))+'" title="'+esc(name)+'">'+(c?(k==='model'&&providerMark(name)||dot(c)):'')+'<span>'+esc(name)+'</span>'+(sub?'<small>'+esc(sub)+'</small>':'')+(st[k]===String(v)?icon('check'):'')+'</button>';
 let html=k!=='status'&&sets[k].length>(k==='model'?1:6)?'<label class="menuSearch">'+icon('search')+'<input type="search" autocomplete="off" aria-label="搜索" placeholder="搜索'+searchLabel(k)+'"></label>':'';
 html+=item('all',k==='status'?'全部状态':k==='bot'?'全部 Bot（含未归属）':'全部'+labels[k]);
 if(k!=='status'&&sets[k].length>1)html+='<button data-choose="'+k+'" class="multiBtn">'+icon('compare')+(st[k]==='multi'?'编辑对比':'多选对比')+'</button>';
 if(k==='bot'){
  const groups=withoutFilter('bot');
  const order=bots.names.map((name,i)=>({name,i,g:groups[i]})).slice(0,bots.unknown);
  order.sort((a,b)=>b.g[R.metric]-a.g[R.metric]||b.g.n-a.g.n);
  const value=g=>!g.n?'暂无请求':unmetered(g)?full(g.n)+' 次请求':costMode()?totalCost(g,true):metricText(g[R.metric],true);
  html+=item('assigned','仅看 Bot')+item(bots.unknown,'未归属',palette.bot[bots.unknown],value(groups[bots.unknown]));
  html+='<div class="menu-title">Orca Bot · '+full(order.length)+'</div>';
  for(const {name,i,g} of order)html+=item(i,name,palette.bot[i],value(g));
 }else if(k==='source'){
  const groups=[...sourceSets].filter(([key,g])=>key!=='multi'&&(g.members.size>1||g.name!==H.sources[[...g.members][0]]));
  if(groups.length)html+='<div class="menu-title">来源分组</div>'+groups.map(([key,g])=>item(key,g.name,g.c,g.members.size+' 个来源')).join('')+'<div class="hr"></div>';
  H.sources.forEach((s,i)=>html+=item(i,s,palette.source[i],s===H.agents[i]?'':H.agents[i]));
 }else if(k==='status')html+=['正常','失败','取消',...(dailyRows.length?['日汇总']:[]),...(H.dims.some(requestOnly)?['仅请求']:[])].map(v=>item(v,v)).join('');
 else{
  const valid=new Set(H.dims.filter((d,i)=>botOK(i)&&sourceOK(d[0])&&routeOK(d[4])).map(d=>d[1]));
  html+=models.map((m,i)=>valid.has(m)?item(i,m,modelColors[m],providerName(m)):'').join('')
 }
 html+='<div class="emptySearch" hidden>没有匹配的结果</div>';

 const p=$('#popover');p.innerHTML=html;p.style.maxHeight='min(420px,68vh)';
 let a=el.getBoundingClientRect(),y=a.bottom+7;
 if(y+p.offsetHeight>innerHeight-12&&a.top>innerHeight/2)y=a.top-p.offsetHeight-7;
 p.style.top=Math.max(8,y)+'px';p.style.left=Math.max(10,Math.min(a.right-p.offsetWidth,innerWidth-p.offsetWidth-10))+'px';
 p.style.maxHeight=Math.min(420,innerHeight-Math.max(8,y)-12)+'px';p.scrollTop=0;const box=p.querySelector('input');if(box&&matchMedia('(pointer:fine)').matches)box.focus({preventScroll:true});
}
function toast(s){const t=$('#toast');clearTimeout(tm);t.hidden=false;t.textContent=s;tm=setTimeout(()=>t.hidden=true,2600)}
async function download(){
 if(!R.ids.length)return;
 toast('正在生成 CSV…');
 const sourceLabel=imported?'CSV':H.native?'本地会话':'Magpie',fields=[T,D,I,O,C,W,F,L,S,H,P,origins],dateStart=date(R.start),dateEnd=date(R.end-day);
 const quote=v=>{let s=String(v);if(/^\s*[=+@-]/.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replaceAll('"','""')+'"':s};
 const ids=R.ids.slice(),directory=bots,hasDaily=!!R.a.daily,hasOnly=!!R.a.only,includeCounts=hasDaily||hasOnly;
 const pieces=['\ufeff时间 (UTC+8),Agent,来源,记录方式,模型,推理强度,Token 总量,新输入,缓存读取,缓存写入,输出,首字耗时 (ms),总耗时 (ms),状态,预估费用 (USD),计价来源'+(directory.enabled?',Bot':'')+',输出速度 (Token/s),速度口径'+(includeCounts?',请求数,成功数':'')+(hasOnly?',Cursor 会话编号（仅本次快照）':'')+'\r\n'];
 for(let j=0;j<ids.length;j+=10000){
  const [T,D,I,O,C,W,F,L,S,H,P,origins]=fields; let s=ids.slice(j,j+10000).map(r=>{
   const d=H.dims[D[r]],[src,m,e,state,route]=d,count=dailyCount(d),only=requestOnly(d);
   const usage=only?Array(7).fill(''):[I[r]+C[r]+O[r]+W[r],I[r],C[r],W[r],O[r],F[r]||'',L[r]||''];
   const speed=addSpeed(speedStats(),O[r],F[r],L[r],state);
   return [count?date(T[r]):iso(T[r]).slice(0,19).replace('T',' '),H.agents[src],H.sources[src],route,m,e,...usage,state,only||P[r]===NA?'':priceString(P[r]),only?'':P[r]===NA?'未计价':SWE_SOURCE[origins[r]]||sourceLabel,
    ...(directory.enabled?[count||only?'':directory.names[directory.byDim[D[r]]]]:[]),speedBasis(speed)?+speedValue(speed).toPrecision(8):'',speedBasis(speed),
    ...(includeCounts?[count||1,only?'':count?d[7]:Number(state==='正常')]:[]),
    ...(hasOnly?[only&&S[r]?S[r]:'']:[])].map(quote).join(',')}).join('\r\n');
  pieces.push(s+'\r\n');await new Promise(res=>setTimeout(res,0))
 }
 const data=new Blob(pieces,{type:'text/csv;charset=utf-8;'});
 if(data.size>64*1024*1024){toast('文件超过 64 MiB，请缩小导出范围');return}
 const bytes=await data.arrayBuffer();
 dialogue('导出用量','<p>按当前筛选整理了 '+full(ids.length)+' 条记录，将保存为 CSV。'+(hasDaily?'日汇总按每天每个模型一行导出，请按「请求数」列求和。':'')+(hasOnly?'Cursor 会话编号仅在本次快照内有效。仅请求记录的用量、计时、费用和成功数留空。':'')+(directory.enabled?'文件包含 Bot 名称，分享前请检查。':'')+'</p><button id="saveCsv" class="ctrl main">选择保存位置</button>');
 $('#saveCsv').onclick=async()=>{
  try{
   const saved=await orca.files.saveAs({suggestedName:'Token-Atlas_'+dateStart+'_'+dateEnd+'.csv',mimeType:'text/csv',data:bytes});
   $('#modal').close();
   if(saved.status==='saved')toast('CSV 已保存')
  }catch{toast('保存失败，请检查目标文件夹的写入权限后重试')}
 };
}
let currentBin;
function hideTip(){
 currentBin=null;
 const tip=$('#tip');if(tip.firstChild)tip.replaceChildren();
 const m=$('#mark');if(m)m.setAttribute('opacity','0')
}
function tooltip(html,x,y,bin=null){
 const tip=$('#tip');currentBin=bin;
 if(html!==null)tip.innerHTML=html;
 tip.style.left=Math.max(8,x+tip.offsetWidth+24>innerWidth?x-tip.offsetWidth-14:x+14)+'px';
 tip.style.top=Math.max(8,Math.min(y+14,innerHeight-tip.offsetHeight-12))+'px'
}
function heatText(j,i){
 const count=R.heatCount[j][i],n=R.heatMissing[j][i];
 if(st.metric!==1&&count&&count===R.heatOnly[j][i])return full(count)+' 次请求 · 未计量';
 if(!costMode())return metricText(R.heat[j][i])+(st.metric===0&&R.heatOnly[j][i]?' +':'');
 return !count?'无请求':count===n?'未计价':dollarsFor(R.heat[j][i])+(n?' · '+n+' 次未计价':'')
}
function tipFor(el,x,y){
 const d=el.dataset;
 if(d.bin!==undefined){
  const b=R.bins[+d.bin];
  if(currentBin===b)return tooltip(null,x,y,b);
  const mark=$('#mark');mark.setAttribute('opacity','.7');mark.setAttribute('x',el.getAttribute('x'));
  const time=intervalTitle(b);
  const active=R.kind==='model'?modelsInBin(R.keys,b.values):R.keys;
  const limit=R.kind==='model'?Math.min(18,Math.max(2,Math.floor((innerHeight-170)/25))):active.length;
  const more=active.length>limit?'<div class="tipMore">还有 '+(active.length-limit)+' 个模型，点击「'+distributionLabel()+'」</div>':'';
  const rows=active.slice(0,limit).map(k=>'<div class="row">'+dot(k.c)+'<span>'+entityLabel(R.kind,k.name)+'</span><b>'+binLabel(b,k)+'</b></div>').join('');
  tooltip('<div class="tt">'+time+'</div><div class="big">'+binTotal(b)+'</div>'+rateTip(b.speed)+rows+more,x,y,b)
 }else if(d.help){
  tooltip(d.help.split('｜').map(s=>'<div>'+esc(s)+'</div>').join(''),x,y)
 }else if(d.heatDay){
  const t=+d.heatDay,g=R.dayList[(t-R.start)/day];
  const values=[tokenLabel(g),full(g.n),totalCost(g)];
  const detail=g.n?values.map((v,i)=>i===st.metric?'':'<div class="row">'+metrics[i][0]+'<b>'+v+'</b></div>').join('')+
   (missing(g)?'<div class="row">'+full(missing(g))+' 次未计价</div>':''):'';
  tooltip('<div class="tt">'+date(t)+' · '+week[(new Date((t+offset)*1000).getUTCDay()+6)%7]+'</div>'+
   '<div class="big">'+dayValue(g,t)+'</div>'+rateTip(g.speed)+detail,x,y);
 }else if(d.cell){
  let [j,i]=d.cell.split(',').map(Number);tooltip('<div class="tt">'+heatName(j)+' · '+pad(i)+':00 – '+pad(i+1)+':00</div><div class="big">'+heatText(j,i)+'</div>',x,y)
 }else if(d.slice!==undefined){let k=R.keys[d.slice];tooltip('<div class="tt">'+entityLabel(R.kind,k.name)+'</div><div class="big">'+(costMode()?totalCost(k.g):metricText(k.v))+'</div>'+pct(k.v,R.a[R.metric],2),x,y)}
}
// Highlight the same series in the chart, legend and distribution together.
function highlightSeries(node){
 const target=node?.closest('.legend button,.rank,.slice');
 const grid=target?.closest('.split')||$('.split[data-highlight]:not([data-highlight=""])');
 if(!grid)return;
 const id=target?.dataset.series??'';
 if(id===(grid.dataset.highlight??''))return;
 grid.dataset.highlight=id;
 for(const series of grid.querySelectorAll('[data-series]')){
  const matches=series.dataset.series===id;
  series.classList.toggle('emphasis',matches);
  series.classList.toggle('dimmed',!!id&&!matches);
 }
}
document.addEventListener('pointerover',ev=>highlightSeries(ev.target));
document.addEventListener('focusin',ev=>highlightSeries(ev.target));
document.addEventListener('focusout',ev=>{if(!ev.relatedTarget)highlightSeries(null)});
document.addEventListener('pointerleave',()=>highlightSeries(null));
const tips='[data-bin],[data-help],[data-cell],[data-heat-day],[data-slice]';
document.addEventListener('pointermove',ev=>{let el=ev.target.closest(tips);if(el)tipFor(el,ev.clientX,ev.clientY);else if($('#tip').firstChild)hideTip()});
document.addEventListener('focusin',ev=>{let el=ev.target.closest(tips);if(el&&el.matches(':focus-visible')){let a=el.getBoundingClientRect();tipFor(el,a.left,a.top)}else hideTip()});
document.addEventListener('keydown',ev=>{
 if(ev.key==='Escape'){hidePop();hideTip()}
 else if(ev.target.matches('[data-heat-day]')){
  const t=+ev.target.dataset.heatDay;
  const dest={ArrowUp:t-day,ArrowDown:t+day,ArrowLeft:t-7*day,ArrowRight:t+7*day,Home:R.start,End:R.end-day}[ev.key];
  if(dest===undefined)return;
  ev.preventDefault();
  const next=$('[data-heat-day="'+dest+'"]');
  if(next){
   $('.calendarGrid [tabindex="0"]').tabIndex=-1;
   next.tabIndex=0;next.focus();
  }
 }
 else if(ev.key==='ArrowDown'&&ev.target.matches('[data-menu]')){ev.preventDefault();if(ev.target.getAttribute('aria-expanded')!=='true')menu(ev.target);$('#popover button')?.focus()}
 else if((ev.key==='ArrowDown'||ev.key==='ArrowUp')&&ev.target.closest('#popover')){ev.preventDefault();let bs=$$('#popover button:not([hidden])');bs[(bs.indexOf(ev.target)+(ev.key==='ArrowDown'?1:-1)+bs.length)%bs.length]?.focus()}
 else if((ev.key==='Enter'||ev.key===' ')&&ev.target.hasAttribute('data-bin')){ev.preventDefault();ev.target.dispatchEvent(new MouseEvent('click',{bubbles:true}))}
});
document.addEventListener('submit',ev=>{
 if(ev.target.id!=='dates')return;ev.preventDefault();const form=new FormData(ev.target);
 const [f,t]=['d0','d1'].map(k=>dayNum(Date.parse(form.get(k)+'T00:00:00+08:00')/1000));
 const [first,last]=calendarBounds();
 if(!(f>=first&&t<=last&&f<=t)){$('#dateerr').textContent='请选择有效的起止日期，结束日期不能早于开始日期。';return}
 $('#modal').close();update({preset:null,from:f,to:t,bucket:null});
 if(needsYear())requestYear();
});
function update(changes,scroll=false){Object.assign(st,{page:0},changes);render();if(scroll)window.scrollTo(0,0)}
function drill(bucket=null,extra={}){update({view:2,bucket,status:'all',...extra},true)}
document.addEventListener('click',ev=>{
 const el=ev.target.closest('button,[data-open],[data-bin],[data-group]'),dlg=$('#modal');
 if(ev.target.closest('.menuSearch'))return;
 if(ev.target===dlg){let rect=dlg.getBoundingClientRect();if(ev.clientX<rect.left||ev.clientX>rect.right||ev.clientY<rect.top||ev.clientY>rect.bottom)dlg.close();return}
 if(!el){hidePop();return}

 const d=el.dataset;
 if(d.appearanceChoice){
  hidePop();hideTip();appearance.choose(d.appearanceChoice);return
 }
 if(d.act==='toggleReaders'){
  const inputs=Array.from(el.closest('form').querySelectorAll('input')),value=inputs.some(i=>!i.checked);
  for(const input of inputs)input.checked=value;
  updateAccess();return
 }
 if(d.act==='readers'){
  const f=$('#main #readerAccess');
  if(f){f.querySelector('input').focus();return}
  dialogue('管理本地来源',accessForm());updateAccess();return
 }
 if(d.act==='history'){if(!R)st.preset=4;requestYear();return}
 if(d.act==='sync'){refreshLive(ev.shiftKey);return}
 if(d.act==='speed'){speedReport();return}
 if(d.act==='showCursor'){update({view:0,source:String(H.sources.indexOf('Cursor')),agSort:null},true);return}
 if(d.act==='cursorRows'){drill(st.bucket,{status:'仅请求'});return}
 if(d.act==='dailyRows'){drill(st.bucket,{status:'日汇总'});return}
 if(d.speedMode!==undefined){
  speedReport(d.speedMode==='1');
  $('#modal [data-speed-mode="'+d.speedMode+'"]').focus({preventScroll:true});return
 }
 if(d.menu){menu(el);return}
 hidePop();hideTip();
 if(dlg.open&&!el.closest('form'))dlg.close();
 if(d.expand!==undefined){const expanded=el.closest('tr').classList.toggle('expanded');el.setAttribute('aria-expanded',String(expanded));return}
 if(d.speedBin!==undefined){
  const b=R.bins[+d.speedBin];if(b)drill([b.start,b.end],{sort:'speed',dir:-1});return
 }
 if(d.act==='costs'){costs();return}
 if(d.act==='catalog'){showCatalog();return}
 if(d.rate!==undefined){editPrice(+d.rate);return}
 if(d.unrate!==undefined){savePrices(models[+d.unrate],null);return}
 if(d.choose){multiDialog(d.choose);return}
 if(d.act==='confirm'){confirmPicks();return}
 if(d.nav!==undefined){
  let v=+d.nav;if(v===st.view)return;
  if(v===2){drill();return}
  update({view:v,status:'all',bucket:null,agSort:null},true);return
 }
 if(d.preset!==undefined){
  update({preset:+d.preset,bucket:null});
  if(needsYear())requestYear();
  return
 }
 if(d.latest!==undefined){const last=dayNum(H.at);update({preset:null,from:last,to:last,bucket:null});return}
 if(d.bot!==undefined){update({bot:d.bot});return}
 if(d.source!==undefined){
  st.source=d.source;
  const exists=H.dims.some((a,i)=>botOK(i)&&sourceOK(a[0])&&routeOK(a[4])&&matchModel(a[1]));
  update({model:exists?st.model:'all'});return
 }
 if(d.model!==undefined){update({model:d.model});return}
 if(d.status!==undefined){update({status:d.status});return}
 if(d.split!==undefined){update({split:+d.split,agSort:null});return}
 if(d.browse!==undefined){update({view:1,source:restrictAgent(d.browse),split:0,agSort:null},true);return}
 if(d.order){update({agSort:d.order,agDir:(st.agSort||R.metric)===d.order?-(st.agSort?st.agDir:-1):-1});return}
 if(d.group||d.drill||d.cross){
  let [kind,i]=(d.group||d.drill||d.cross).split(',');
  let field=kind==='agent'?'source':kind,id=kind==='agent'?restrictAgent(i):i;
  if(kind==='agent'&&st.source!=='all'&&H.sources.every((s,j)=>!sourceOK(j)||agentIdx[j]===+i))id=st.source;
  if(d.group){update({[field]:id===st[field]?'all':id},true);return}
  if(d.drill){
   const b=R.bins[d.period];
   drill(b?[b.start,b.end]:null,{[field]:id});return
  }
  update({[field]:id,view:kind==='model'?1:3,split:0,agSort:null},true);return
 }

 if(d.metric!==undefined){update({metric:+d.metric,agSort:null});return}
 if(d.mode!==undefined){update({mode:+d.mode});return}
 if(d.bin!==undefined){const b=R.bins[+d.bin];if(b.count)drill([b.start,b.end]);else toast('该时段没有记录');return}
 if(d.heatDay){
  const t=+d.heatDay,g=R.dayList[(t-R.start)/day];
  if(g.n)drill([t,t+day]);else toast(date(t)+' · '+dayValue(g,t));
  return
 }
 if(d.cell){
  let [j,h]=d.cell.split(',').map(Number);
  if(R.days<=7){const t=R.start+j*day+h*hr;if(R.heat[j][h]||R.ids.some(i=>T[i]>=t&&T[i]<t+hr))drill([t,t+hr]);else toast('该时段没有记录');return}
  toast(heatName(j)+' '+pad(h)+':00 · '+heatText(j,h));return
 }
 if(d.openSource!==undefined){drill(null,{source:d.openSource});return}
 if(d.open!==undefined){request(+d.open);return}
 if(d.day!==undefined){drill(null,{preset:null,from:+d.day,to:+d.day});return}
 if(d.pair){let [source,model]=d.pair.split(',');update({source,model},true);return}
 if(d.sort){update({sort:d.sort,dir:st.sort===d.sort?-st.dir:-1});return}
 if(d.page!==undefined){st.page=+d.page;$('#rows').innerHTML=rowHTML();$('.pages').innerHTML=pager();$('.tablepanel').scrollIntoView({block:'start'});return}
 switch(d.act){

  case 'unroute':update({route:'all'});break;

  case 'info':info();break;case 'calendar':calendar();break;case 'distribution':distribution();break;
  case 'clear':update({bot:'all',source:'all',model:'all',route:'all',status:'all',bucket:null});break;case 'clearbucket':update({bucket:null});break;
  case 'export':download();break;case 'close':dlg.close();break;
 }
});
window.addEventListener('pageshow',()=>{if(R){drawChart();ribbons()}})
window.addEventListener('scroll',()=>{hideTip();hidePop()},{passive:true});
document.addEventListener('pointerleave',hideTip);
let resizeID;
let viewportWidth=innerWidth;window.addEventListener('resize',()=>{hideTip();if(viewportWidth!==innerWidth){hidePop();viewportWidth=innerWidth;}cancelAnimationFrame(resizeID);resizeID=requestAnimationFrame(()=>{ribbons();drawChart()})});

const systemScheme=matchMedia('(prefers-color-scheme: dark)');
const hostScheme=()=>document.documentElement.classList.contains('dark')?'dark':
 document.documentElement.classList.contains('light')?'light':systemScheme.matches?'dark':'light';
$('#theme').innerHTML=[['auto','跟随 Orca','source'],['light','浅色','sun'],['dark','深色','moon']].map(
 ([mode,label,path])=>'<button type="button" data-appearance-choice="'+mode+'" aria-label="'+label+'" title="'+label+'">'+icon(path)+'</button>').join('');
const appearance=appearanceController({
 scheme:hostScheme(),paint:paintTheme,save:orca.plugin?mode=>ask('appearance',{mode}):null,
 onError:()=>toast('主题偏好保存失败，已恢复之前的选择')
});
orca.on('theme',({colorScheme})=>appearance.hostChanged(colorScheme));
new MutationObserver(()=>appearance.hostChanged(hostScheme())).observe(document.documentElement,{attributes:true,attributeFilter:['class']});
systemScheme.addEventListener('change',()=>appearance.hostChanged(hostScheme()));
if(orca.plugin){
 orca.plugin.on('changed',event=>{
  appearance.received(event?.appearance);
  if(!event?.appearanceOnly)syncLive();
 });
 // Historical snapshot files do not ask for live reader state.
 ask('appearance').then(reply=>appearance.received(reply?.appearance)).catch(()=>{});
 setInterval(()=>{if(!document.hidden)syncLive()},30000);
 window.addEventListener('focus',()=>syncLive());
}
watch(openSnapshot).then(session=>{
 window.addEventListener('pagehide',()=>session.dispose(),{once:true});
}).catch(problem);
