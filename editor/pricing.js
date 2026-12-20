// Shared by the Orca worker, editor and standalone build. Never modify raw prices.
// https://docs.devin.ai/desktop/models, checked 2026-12-18.
// Integer units of $0.00000001 allow a single cached token at $0.05 / million.
export const PRICE_UNIT=100000000, UNQUOTED=0xffffffff, NO_PRICE=-1;
export const SWE_MODES={list:'标准价折算',included:'套餐内免费',trial:'试用套餐',enterprise:'企业 ACU'};
export const SWE_SOURCE=['','自定义单价','SWE-2.1 标准价折算','SWE-2.1 套餐内免费',
  'SWE-2.1 试用免费期','SWE-2.1 试用优惠价','SWE-2.1 企业优惠价','SWE-2.1 优惠期后标准价','内置标准价','内置长上下文价','内置峰时价折算'];
// Per million new input, output, cache read and short-lived cache write USD.
// Public rate cards and assumptions are documented in README.md. Match
// exact local model names only. Explicit provider quotes take precedence.
const astra=[8,40,.4,10,272000], sol=[2,10,.1,2.5,272000];
const opus=[5,25,.5,6.25], sonnet=[3,15,.3,3.75];
// Antigravity labels it Gemini 4 Helium. The collector renders the API ID
// gemini-helium as "Gemini helium". Keep snapshot and custom-rate keys intact.
const helium=[1.5,7.5,.075,null];
export const standardRates=new Map([
  ['GPT-6.3 Astra',astra],['GPT-6.2 Astra',astra],['GPT-6.2 Sol',sol],['GPT-6.1 Sol',sol],
  ['GPT-6 Astra',[10,50,1,12.5,272000]],['GPT-6.1 Terra',[1,5,.05,1.25,272000]],
  ['GPT-5.6 Sol',[5,30,.5,6.25,272000]],['GPT-5.6 Luna',[.2,1.2,.02,null,272000]],
  ['GPT-5.6 Terra',[2,12,.2,null,272000]],['GPT-5.5',[5,30,.5,null,272000]],
  ['GPT-5.4',[2.5,15,.25,null,272000]],
  ['grok-4.5',[2,6,.3,null]],['SWE-2',[3,15,.3,null]],['SWE-2 Flash',[.1,.5,.01,.125]],
  ['deepseek-flash',[.3,1.2,.006,null]],['deepseek-v4-flash',[.3,1.2,.006,null]],
  ['Gemini 4 Helium',helium],['Gemini Helium',helium],['Gemini helium',helium],
  ['Gemini 4 Neon',[3,15,.15,null]],['Gemini 4 Carbon',[4,20,.2,null]],
  ['Claude Fable 5.2',[8,40,.2,10]],['Claude Opus 5.5',[4,20,.2,5]],
  ['Claude Sonnet 5.5',[2,10,.1,2.5]],['Claude Sonnet 5',[2,10,.2,2.5]],
  ['Claude Opus 5',opus],['Claude Opus 4.8',opus],['Claude Opus 4.7',opus],
  ['Claude Opus 4.6',opus],['Claude Opus 4.5',opus],
  ['Claude Sonnet 4.6',sonnet],['Claude Sonnet 4.5',sonnet]
]);
export const isSweQuote=origin=>origin>=2&&origin<=7;
const promoStart=Date.parse('2026-12-09T00:00:00-08:00')/1000;
const promoEnd=Date.parse('2027-01-31T00:00:00-08:00')/1000;

export function sweModeOrDefault(code){
  return typeof code==='string'&&Object.hasOwn(SWE_MODES,code)?code:'list';
}
export function sweListCost(input,output,read){
  return 200*input+1000*output+20*read;
}
export function quoteRows(header,columns,rates,mode='list'){
  const [time,dim,input,output,read,write,,,,raw]=columns;
  const values=new Float64Array(header.n),origins=new Uint8Array(header.n);
  mode=sweModeOrDefault(mode);
  const prices=header.dims.map(([src,name,effort,status,route])=>({
    only:status==='仅请求',
    daily:status==='日汇总',
    peak:name==='deepseek-flash'||name==='deepseek-v4-flash',
    list:status==='日汇总'||(header.native&&route==='本地会话')?standardRates.get(name):undefined,
    custom:rates.get(name)?.map(x=>BigInt(x)),
    local:name==='SWE-2.1' && route==='本地会话' &&
      /^(Devin|Devin Local)$/i.test(header.agents?.[src]||'') &&
      !/ultrafast|lightning|cyber/i.test(effort)
  }));
  for(let i=0;i<header.n;i++){
    if(prices[dim[i]].only){values[i]=NO_PRICE;continue}
    if(raw[i]!==UNQUOTED){values[i]=raw[i]*100;continue}
    values[i]=NO_PRICE;
    const {custom,local,list:card,peak,daily}=prices[dim[i]];
    if(custom){
      // Preserve the existing six-decimal manual rate contract, including free overrides.
      const value=(BigInt(input[i])*custom[0]+BigInt(output[i])*custom[1]+
        BigInt(read[i])*custom[2]+BigInt(write[i])*custom[3]+500000n)/1000000n;
      // Daily totals can exceed the single-request microdollar ceiling.
      if(daily?value*100n<=BigInt(Number.MAX_SAFE_INTEGER):value<BigInt(UNQUOTED)){
        values[i]=Number(value)*100;origins[i]=1
      }
      continue;
    }
    if(card){
      const [a,b,c,d,limit]=card;
      if(write[i]&&d==null)continue;
      // The daily token sum provides no individual context lengths.
      const long=!daily&&limit&&input[i]+read[i]+write[i]>limit;
      // Scale each rate first so Helium cache reads cost exactly 7.5 units
      // per token, then round the whole request once.
      const prompt=input[i]*(a*100)+read[i]*(c*100)+write[i]*(d*100);
      values[i]=Math.round(prompt*(long?2:1)+output[i]*(b*100)*(long?1.5:1));
      origins[i]=long?9:peak?10:8;
      continue;
    }
    // No published separate cache-write rate. Leave such rows open for manual pricing.
    if(!local||write[i]!==0)continue;
    const list=sweListCost(input[i],output[i],read[i]);
    if(mode==='list'){values[i]=list;origins[i]=2}
    else if(mode==='included'){values[i]=0;origins[i]=3}
    else if(mode==='trial'&&time[i]<promoStart){values[i]=0;origins[i]=4}
    else if(time[i]<promoEnd){values[i]=list/4;origins[i]=mode==='trial'?5:6}
    else{values[i]=list;origins[i]=7}
  }
  return {values,origins};
}
