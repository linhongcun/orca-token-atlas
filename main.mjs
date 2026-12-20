import {randomBytes} from 'node:crypto';
import {aggregate,DAY,midnight,now,pack,packAsync,PART,ratesFrom,statusItem,validRate} from './usage.mjs';
import {mergeToday} from './merge.mjs';
import {localFiles} from './local.mjs';
import {quoteRows,sweModeOrDefault} from './editor/pricing.js';

import {readers,selectedReaders,nativeKey} from './sources.mjs';

function settings(input){
  return {
    interval:[0,5,10,15,30,60].includes(input.interval)?input.interval:5,
    bar:['tokens','cost','both','off'].includes(input.bar)?input.bar:'both'
  };
}
const grantKey='native-readers-v2';
const rateKey='model-rates-v1';
const modeKey='swe21-mode-v1';
const appearanceKey='appearance-v1';
const validAppearance=mode=>['auto','light','dark'].includes(mode);
const uid=()=>randomBytes(12).toString('hex');
const blockSize=PART/4*3; // Encode only the requested part, aligned to base64 triplets.
const parts=bytes=>Math.ceil((bytes?.length||0)/blockSize);
function makePatch(value,base,n,remap){
  if(!n||n>=value.header.n||remap.sessions.length>160000)return null;
  const header={...value.header,n,remap};
  const bytes=pack({header,columns:value.columns.map(col=>col.subarray(0,n))});
  return {base,bytes};
}
let active;

export function service(orca,files,clock=now){
  let cfg=settings({}),rates=new Map(),cache=new Map(),data=null,snapshot=null,patch=null,version=uid(),revision=uid();
  let job=null,epoch=0,timer,stopped=false,next=Infinity,lastDay=midnight(clock()),error='',initializing=true;
  let pendingSettings=Promise.resolve(),saving=Promise.resolve();
  let sweMode='list',quotes,selected=[],appearance='auto';
  const needsAccess=()=>selected.length===0;
  const subscriptions=[];
  // A source is expanded only on demand. Its successful snapshot determines
  // the refresh window, so a failed expansion cannot change subsequent scans.
  const historyDays=()=>data && midnight(data.header.at)-data.header.begin===364*DAY?365:30;
  const historyReady=()=>historyDays()===365&&midnight(data.header.at)===midnight(clock());
  // Today's incremental scan never visits the CC Switch database. Keep
  // its historical warning until the next full scan without forcing one.
  const currentWarnings=h=>JSON.stringify(selected.includes('ccswitch')
    ? h.warnings.filter(s=>!s.includes('CC Switch')) : h.warnings);
  function progress(){
    return {appearance,access:{readers,selected},
      interval:cfg.interval,busy:!!job||initializing,scanDays:job?.days??0,error,
      historyReady:historyReady(),historyPending:job?.days===365||!!job?.expand,
      historyDays:historyDays(),earliest:data?.columns[0].at(-1)??0};
  }
  function summary(range){
    const k=midnight(clock())+':'+range;
    if(!quotes&&data)quotes=quoteRows(data.header,data.columns,rates,sweMode);
    const available=range!=='365d'||historyReady();
    if(!cache.has(k))cache.set(k,aggregate(available?data:null,rates,range,clock(),sweMode,quotes));
    return {...cache.get(k),...progress()};
  }
  function state(){
    return {version,revision,parts:parts(snapshot),source:nativeKey(selected),...progress(),
      patch:patch?{base:patch.base,parts:parts(patch.bytes)}:null,
      at:data?.header.at||0,rates:[...rates],sweMode};
  }
  function announce(){
    if(stopped)return;
    const today=summary('today');
    orca.host.call('statusBar.update',statusItem(today,cfg.bar)).catch(()=>orca.log('状态栏更新失败'));
    orca.panels.post('changed',{at:today.at,version,revision,busy:today.busy,appearance});
  }
  function accept(value,bytes,update=null){
    cache.clear();quotes=null;data=value;snapshot=bytes;version=uid();
    patch=update&&update.bytes.length<bytes.length?update:null;
  }
  function schedule(){
    next=cfg.interval&&!needsAccess()?clock()+cfg.interval*60:Infinity;
  }
  function history(){
    if(historyReady())return {ok:true};
    if(job){
      // Multiple views may ask while a normal refresh is finishing.
      if(job.days!==365&&!job.expand){job.expand=true;announce()}
      return {ok:true};
    }
    return start(true,365);
  }
  function start(full,windowDays=historyDays(),force=false){
    if(needsAccess())return {ok:false,error:'请先选择要读取的本地来源。'};
    if(stopped||initializing||job)return {ok:false,error:'正在更新，请稍候。'};
    const key=epoch,scope=nativeKey(selected),controller=new AbortController(),startedDay=midnight(clock());
    const current=()=>!stopped&&key===epoch&&!controller.signal.aborted;
    job=controller;
    const partial=!full&&data?.header.sessionKeys&&midnight(data.header.at)===startedDay;
    controller.days=partial?1:windowDays;
    if(controller.days===365)error='';
    schedule();announce();
    async function collect(){
      try{
        let value=await files.scan(scope,controller.days,controller.signal,force),update=null;
        if(!current())return;
        if(partial){
          const n=value.header.n,remap={};
          try{
            if(data.header.incomplete||value.header.incomplete||value.header.sourceKey!==data.header.sourceKey ||
               currentWarnings(value.header)!==currentWarnings(data.header))throw Error('sources');
            value=mergeToday(data,value,remap);
          }catch{
            controller.days=controller.expand?365:windowDays;announce();
            value=await files.scan(scope,controller.days,controller.signal);
          }
          if(controller.days===1&&current())update=makePatch(value,version,n,remap);
        }
        if(!current())return;
        if(value.header.incomplete&&data&&!data.header.incomplete){
          error='部分会话未能读取，请检查来源权限或稍后重试。';return;
        }
        const span=controller.days===1?windowDays:controller.days;
        if(!value.header.n||midnight(value.header.at)!==midnight(clock())||
           value.header.begin!==midnight(value.header.at)-(span-1)*DAY)throw Error('incomplete');
        const bytes=await packAsync(value);
        if(!current())return;
        if(midnight(value.header.at)!==midnight(clock()))throw Error('rollover');
        error='';
        try{if(!value.header.incomplete)await files.save(scope,bytes)}catch{error='已更新，本次快照未能写入本地缓存。'}
        if(current())accept(value,bytes,update);
      }catch(e){
        if(current())error=e.publicMessage||(controller.days===365?'近一年用量读取失败，请重试。':'本次刷新失败，请稍后重试。');
      }finally{
        if(current()){
          job=null;
          if(controller.expand&&controller.days!==365&&!historyReady()){
            start(true,365);return;
          }
          if(cfg.interval&&midnight(clock())!==startedDay)next=clock();
          else if(clock()>=next)schedule();
          announce();
        }
      }
    }
    controller.done=collect();
    return {ok:true};
  }
  function tick(){
    if(stopped||initializing)return;
    const today=midnight(clock());
    if(today!==lastDay){
      lastDay=today;cache.clear();announce();
      if(cfg.interval&&!needsAccess())next=clock();
    }
    if(!job&&clock()>=next)start(false);
  }
  // Only explicit reader grants determine which cache and sessions may be read.
  // Older Orca profiles can still have a saved source setting.
  async function loadSelection(initial=false){
    if(stopped)return;
    // A history-only grant may have no rows in the past month. Keep an
    // already requested year when enabling backfill on an existing view.
    const archive=id=>id==='ccswitch'||id==='cursor';
    const backfillYear=selected.some(archive)&&(selected.every(archive)||historyDays()===365);
    epoch++;initializing=true;error='';
    job?.abort();job=null;accept(null,null);announce();
    if(needsAccess()){
      initializing=false;next=Infinity;announce();return;
    }
    try{
      const saved=await files.load(nativeKey(selected));
      if(saved)accept(saved.data,saved.bytes);
    }catch{error='缓存无法读取，请重新刷新。'}
    if(stopped)return;
    initializing=false;
    if(cfg.interval||!initial)start(true,backfillYear?365:historyDays());
    else announce();
  }
  async function configure(){
    const updated=settings(await orca.settings.get());
    if(stopped)return;
    const prev=cfg;cfg=updated;
    if(prev.interval!==cfg.interval){
      schedule();
      if(!prev.interval&&cfg.interval&&!job)start(false);
    }
    announce();
  }
  async function grant({ids}={}){
    if(!Array.isArray(ids))return {ok:false};
    const choice=selectedReaders(ids);
    if(choice.length!==ids.length)return {ok:false};
    await orca.storage.set(grantKey,choice);
    if(nativeKey(choice)===nativeKey(selected))return {ok:true};
    selected=choice;
    await loadSelection();
    return {ok:true};
  }
  async function setRate({name,value}={}){
    if(typeof name!=='string'||!name||name.length>512||!(value===null||validRate(value)))return {ok:false};
    const nextRates=new Map(rates);
    if(value===null)nextRates.delete(name);else nextRates.set(name,value);
    if(nextRates.size>300)return {ok:false};
    await orca.storage.set(rateKey,[...nextRates]);
    rates=nextRates;return reprice();
  }
  async function setSweMode({mode}={}){
    if(sweModeOrDefault(mode)!==mode)return {ok:false};
    await orca.storage.set(modeKey,mode);
    sweMode=mode;return reprice();
  }
  async function appearanceRequest(input){
    if(!Object.hasOwn(input,'mode'))return {ok:true,appearance};
    const {mode}=input;
    if(!validAppearance(mode))return {ok:false};
    if(mode!==appearance){
      await orca.storage.set(appearanceKey,mode);
      appearance=mode;
      // A palette change does not invalidate pricing, charts or live data.
      orca.panels.post('changed',{appearance,appearanceOnly:true});
    }
    return {ok:true,appearance};
  }
  function reprice(){
    revision=uid();cache.clear();quotes=null;announce();
    return {ok:true,revision,rates:[...rates],sweMode};
  }
  async function open(kind){
    try{await files.open(kind);return {ok:true}}
    catch{return {ok:false,error:kind==='dashboard'?'请从标签页的「＋」菜单选择 Token Atlas 用量看板。':'请在工作区右侧栏点击 Token Atlas。'}}
  }
  async function initialize(){
    try{rates=ratesFrom(await orca.storage.get(rateKey))}
    catch{orca.log('自定义单价读取失败')}
    try{sweMode=sweModeOrDefault(await orca.storage.get(modeKey))}
    catch{orca.log('SWE-2.1 计价方式读取失败')}
    try{selected=selectedReaders(await orca.storage.get(grantKey))}
    catch{orca.log('本地来源读取失败，等待重新选择')}
    try{
      const saved=await orca.storage.get(appearanceKey);
      if(validAppearance(saved))appearance=saved;
    }catch{orca.log('外观偏好读取失败，已跟随 Orca')}
    cfg=settings(await orca.settings.get());
    await loadSelection(true);
    if(stopped)return;
    subscriptions.push(orca.settings.onDidChange(()=>{
      pendingSettings=pendingSettings.then(()=>configure()).catch(()=>{
        error='暂时无法更新插件设置。';announce();
      });
    }));
    // Real wall clock, so sleep and a change of Beijing date do not pile up jobs.
    timer=setInterval(tick,10000);timer.unref?.();
  }
  function launch(){
    const ready=initialize().catch(()=>{
      initializing=false;error='无法读取插件配置，请在 Orca 中重启 Token Atlas。';announce();
    });
    const handle=(name,fn)=>subscriptions.push(orca.panels.handle(name,async (input)=>{
      await ready;return fn(input||{});
    }));
    handle('summary',p=>summary(['7d','30d','365d','yesterday'].includes(p.range)?p.range:'today'));
    handle('history',history);
    handle('access',p=>{
      const operation=pendingSettings.then(()=>grant(p));
      pendingSettings=operation.catch(()=>{});
      return operation.catch(()=>({ok:false}));
    });
    handle('refresh',p=>p.full===true&&p.days===365?start(true,365,p.force===true):start(p.full===true,historyDays(),p.force===true));
    handle('open',()=>open('dashboard'));
    handle('state',state);
    handle('part',({version:id,index,base})=>{
      const bytes=base===undefined?snapshot:patch&&base===patch.base?patch.bytes:null;
      if(!bytes||id!==version||!Number.isInteger(index)||index<0||index*blockSize>=bytes.length)return null;
      return bytes.toString('base64',index*blockSize,Math.min(bytes.length,(index+1)*blockSize));
    });
    for(const [name,save] of [['rate',setRate],['sweMode',setSweMode],['appearance',appearanceRequest]])handle(name,v=>{
      saving=saving.then(()=>save(v)).catch(()=>({ok:false}));return saving;
    });
    const command=(name,fn)=>subscriptions.push(orca.commands.register(name,async()=>{
      await ready;const result=await fn();return result.ok?(name==='atlas.refresh'?'正在更新近 '+historyDays()+' 天的用量':''):result.error;
    }));
    command('atlas.overview',()=>open('usage'));
    command('atlas.dashboard',()=>open('dashboard'));
    command('atlas.refresh',()=>start(true,historyDays(),true));
    return ready;
  }
  async function stop(){
    stopped=true;clearInterval(timer);
    for(const sub of subscriptions)sub.dispose();
    job?.abort();
    await Promise.allSettled([job?.done,saving]);
  }
  return {launch,stop,tick,settle:async()=>{await pendingSettings;while(job&&!stopped)await job.done}};
}
export default function activate(orca){
  active=service(orca,localFiles());
  return active.launch();
}
export async function deactivate(){
  await active?.stop();active=undefined;
}
