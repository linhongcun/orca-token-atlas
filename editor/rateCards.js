// Public USD list prices per million tokens, updated 2026-12-22. See README for
// the sources. Each tier is [new input, output, cache read, short cache write].
// A null rate means "not published", never free. Keep manual and snapshot keys
// verbatim. Only exact aliases are safe for models with independently priced variants.
export const catalog=[];
const index=new Map();
const key=name=>name.toLowerCase().replaceAll(' ','-');
export const lookupCard=name=>index.get(key(name));
const tier=(min,rates)=>({min,rates});
function add(name,rates,{aliases=[],additional=[],...options}={}){
  const card={name,aliases:[...new Set([key(name),...aliases])],tiers:[tier(0,rates),...additional],...options};
  for(const id of card.aliases){
    if(index.has(id))throw Error('Duplicate pricing alias '+id);
    index.set(id,card);
  }
  catalog.push(card);
}
export function tiersAt(card,ts){
  return card.change && ts>=card.change.at ? card.change.tiers : card.tiers;
}
// UTC for calendar-only announcements. No date is inferred from a session's
// first/last event; the worker uses the individual request's timestamp.
const change=(date,rates)=>({at:Date.parse(date+'T00:00:00Z')/1000,tiers:[tier(0,rates)]});

// OpenAI. The long tier includes the entire request once input exceeds 272k.
function gpt(name,rates,aliases=[]){
  const long=rates.map((r,i)=>r===null?null:Math.round(r*(i===1?1500:2000))/1000);
  add(name,rates,{aliases,additional:[tier(272001,long)]});
}
gpt('GPT-6.3 Astra',[8,40,.4,10]);
gpt('GPT-6.2 Astra',[8,40,.4,10]);
gpt('GPT-6.2 Sol',[2,10,.1,2.5]);
gpt('GPT-6.1 Sol',[2,10,.1,2.5]);
gpt('GPT-6.1 Terra',[1,5,.05,1.25]);
gpt('GPT-6 Astra',[10,50,1,12.5]);
gpt('GPT-6 Sol',[2,10,.2,2.5]);
gpt('GPT-6 Luna',[.1,.5,.01,.125]);
gpt('GPT-5.6 Sol',[5,30,.5,6.25]);
gpt('GPT-5.6 Luna',[.2,1.2,.02,.25]);
gpt('GPT-5.6 Terra',[2,12,.2,2.5],['claude-ocx-native--gpt-5.6-terra']);
gpt('GPT-5.5',[5,30,.5,null]);
gpt('GPT-5.5 Pro',[30,180,null,null]);
gpt('GPT-5.4',[2.5,15,.25,null]);
gpt('GPT-5.4 Pro',[30,180,null,null]);
add('GPT-5.4 Mini',[.75,4.5,.075,null]);
add('GPT-5.4 Nano',[.2,1.25,.02,null]);
for(const name of ['GPT-5.3 Codex','GPT-5.3 Chat Latest','GPT-5.2 Codex','GPT-5.2'])
  add(name,[1.75,14,.175,null]);
add('GPT-5.2 Pro',[21,168,null,null]);
for(const name of ['GPT-5.1 Codex Max','GPT-5.1 Codex','GPT-5.1','GPT-5 Codex','GPT-5'])
  add(name,[1.25,10,.125,null]);
add('GPT-5.1 Codex Mini',[.25,2,.025,null]);
add('GPT-5 Mini',[.25,2,.025,null]);
add('GPT-5 Nano',[.05,.4,.005,null]);
add('GPT-5 Pro',[15,120,null,null]);
add('GPT-4.1',[2,8,.5,null]);
add('GPT-4.1 Mini',[.4,1.6,.1,null]);
add('GPT-4o',[2.5,10,1.25,null]);
add('GPT-4o Mini',[.15,.6,.075,null]);

// Anthropic. Accept the hyphenated API IDs as well as the collector's labels.
function claude(family,version,rates,additional=[]){
  const name='Claude '+family+' '+version;
  add(name,rates,{aliases:[key(name).replace('.','-')],additional});
}
for(const family of ['Fable','Mythos']){
  claude(family,'5.2',[8,40,.2,10]);
  claude(family,'5.1',[10,50,.25,12.5]);
  claude(family,'5',[10,50,1,12.5]);
}
for(const v of ['5.6','5.5'])claude('Opus',v,[4,20,.2,5]);
for(const v of ['5','4.8','4.7','4.6','4.5'])claude('Opus',v,[5,25,.5,6.25]);
for(const v of ['4.1','4'])claude('Opus',v,[15,75,1.5,18.75]);
for(const v of ['5.6','5.5'])claude('Sonnet',v,[2,10,.1,2.5]);
claude('Sonnet','5',[2,10,.2,2.5]);
for(const v of ['4.6','4.5','4'])claude('Sonnet',v,[3,15,.3,3.75]);
claude('Haiku','5.5',[.1,.5,.01,.125],[tier(100001,[.5,2.5,.05,.625])]);
claude('Haiku','4.5',[1,5,.1,1.25]);

// Google standard text prices. Never infer cache writes from input tokens.
function gemini4(name,a,b,c,aliases=[]){
  add(name,[a,b,c,null],{aliases,change:change('2027-01-12',[a,b,c,a*1.25]),
    note:'2027-01-12 起单独记录的缓存写入按新输入的 1.25 倍计。'});
}
gemini4('Gemini 4 Carbon',4,20,.2);
gemini4('Gemini 4 Neon',3,15,.15);
gemini4('Gemini Helium',1.5,7.5,.075,['gemini-4-helium']);
gemini4('Gemini 4 Hydrogen',1.5,7.5,.075,['gemini-4-hydrogen-tiered-high']);
add('Gemini 4 Argon',[2,10,.1,null],{aliases:['gemini-4-argon-trial'],intro:true,change:change('2026-12-01',[4,20,.2,null]),
  note:'历史型号。Trial 也按公开 API 价折算，2026-11-30 前含当日按首发价。'});
for(const name of ['Gemini 3.8 Flash','Gemini 3.6 Flash'])
  add(name,[.75,3.75,.075,null],{change:change('2027-01-01',[1.5,7.5,.15,null]),note:'2027-01-01 起三项单价翻倍。'});
add('Gemini 3.5 Flash Lite',[.3,2.5,.03,null]);
add('Gemini 3.1 Pro Preview',[2,12,.2,null],{aliases:['gemini-3.1-pro'],additional:[tier(200001,[4,18,.4,null])]});
add('Gemini 3.1 Flash Lite',[.25,1.5,.025,null]);
add('Gemini 3 Flash Preview',[.5,3,.05,null]);
add('Gemini 2.5 Flash Lite',[.1,.4,.01,null]);

// xAI's boundary is inclusive, unlike the GPT and Claude thresholds.
function grok(name,base,long,aliases=[]){
  add(name,base,{aliases,additional:[tier(200000,long)]});
}
grok('Grok 4.7',[2,6,.5,null],[4,12,1,null],['grok-4.7-latest']);
grok('Grok 4.7 Fast',[4,12,1,null],[6,18,1.5,null]);
grok('Grok 4.6',[2,6,.5,null],[4,12,1,null]);
grok('Grok 4.5',[2,6,.3,null],[4,12,.6,null],['claude-ocx-xai--grok-4.5']);
grok('Grok 4.3',[1.25,2.5,.2,null],[2.5,5,.4,null]);

// Devin's local SWE-2.1 plan selection stays in pricing.js.
add('SWE-2.1',[2,10,.2,null],{aliases:['swe-2-1'],plan:true,note:'Devin 本地标准版可切换套餐计价方式。'});
add('SWE-2.1 Ultrafast',[5,25,.5,null],{aliases:['swe-2-1-ultrafast'],note:'不适用标准版套餐减免。'});
add('SWE-2',[3,15,.3,null]);
add('SWE-2 Flash',[.1,.5,.01,.125]);

// DeepSeek list equivalents use the peak price even for day-only rollups.
add('DeepSeek Flash',[.3,1.2,.006,null],{peak:true,aliases:['deepseek-v4-flash','deepseek-v4-flash-vision-exp',
  'deepseek-v4.1-flash','deepseek-v4.1-flash-1017','deepseek-v4.1-flash-1214']});
add('DeepSeek V4 Pro',[1.32,3.96,.044,null],{peak:true,aliases:['deepseek-v4-pro-0813']});

// Z.ai, Kimi, MiniMax and Qwen global API price cards, not local subscriptions.
for(const v of ['5.4','5.3','5.2','5.1'])add('GLM-'+v,[1.4,4.4,.26,null]);
add('GLM-5.3 Flash',[.15,.5,.03,null]);
add('GLM-5.3 FlashX',[.37,1.25,.075,null]);
add('GLM-5.3 FlashX Legal',[.37,1.25,.075,null]);
add('GLM-5',[1,3.2,.2,null]);
for(const v of ['4.7','4.6','4.5'])add('GLM-'+v,[.6,2.2,.11,null]);
add('GLM-4.7 FlashX',[.07,.4,.01,null]);
for(const v of ['4.7','4.5'])add('GLM-'+v+' Flash',[0,0,0,0]);
add('Kimi K3.1 Pro',[2,10,.2,2],{aliases:['k3.1-pro']});
add('Kimi K3.1 Pro Highspeed',[4,20,.2,4],{aliases:['k3.1-pro-highspeed']});
add('Kimi K3',[3,15,.3,3],{aliases:['k3','k3-256k'],note:'含 Kimi Code 的 k3 和 k3-256k，按 API 价折算。'});
add('Kimi K2.7 Code',[.95,4,.19,null]);
add('Kimi K2.7 Code Highspeed',[1.9,8,.38,null]);
add('Kimi K2.6',[.95,4,.16,null]);
add('MiniMax M4',[.8,3.1,.05,null]);
add('MiniMax M4 Highspeed',[1.6,6.2,.1,null]);
add('MiniMax M3.1 Flash',[.15,.6,.015,null]);
add('MiniMax M3',[.3,1.2,.06,null],{additional:[tier(512001,[.6,2.4,.12,null])]});
add('Qwen4 Max',[1.5,4.5,.075,1.875]);
add('Qwen4 35B A3B',[.06,.36,.003,.075]);
add('Qwen3.8 Max',[2,6,.25,2.5],{note:'缓存读取按隐式缓存估算。'});
add('Qwen3.8 Flash',[.15,.47,.016,null]);
add('Qwen3.7 Max',[2.5,7.5,.5,null]);

// Mistral, standard global endpoint (no regional inference surcharge).
add('Mistral 5 Flash',[.21,.6,.025,null],{aliases:['mistral-5-0-flash']});
add('Mistral 5 Nano',[.105,.3,.0125,null],{aliases:['mistral-5-0-nano']});
add('Mistral Large 4',[.7,2.1,.07,null],{aliases:['mistral-large-4-0']});
add('Mistral Small 4',[.15,.6,null,null],{aliases:['mistral-small-4-0-26-03','mistral-small-2603']});
