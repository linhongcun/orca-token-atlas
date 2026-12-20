import {lookupCard,tiersAt} from './rateCards.js';
// Shared by the Orca worker, editor and standalone build. Never modify raw prices.
// https://docs.devin.ai/desktop/models, checked 2026-12-20.
// Integer units of $0.00000001 allow a single cached token at $0.05 / million.
export const PRICE_UNIT=100000000, UNQUOTED=0xffffffff, NO_PRICE=-1;
export const SWE_MODES={list:'标准价折算',included:'套餐内免费',trial:'试用套餐',enterprise:'企业 ACU'};
export const SWE_SOURCE=['','自定义单价','SWE-2.1 标准价折算','SWE-2.1 套餐内免费',
  'SWE-2.1 试用免费期','SWE-2.1 试用优惠价','SWE-2.1 企业优惠价','SWE-2.1 优惠期后标准价','内置标准价','内置长上下文价','内置峰时价折算','首发价折算'];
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
    list:status==='日汇总'||(header.native&&route==='本地会话')?lookupCard(name):undefined,
    custom:rates.get(name)?.map(x=>BigInt(x)),
    local:name==='SWE-2.1' && route==='本地会话' &&
      /^(Devin|Devin Local)$/i.test(header.agents?.[src]||'') &&
      !/ultrafast|lightning|cyber/i.test(effort)
  }));
  for(let i=0;i<header.n;i++){
    if(prices[dim[i]].only){values[i]=NO_PRICE;continue}
    if(raw[i]!==UNQUOTED){values[i]=raw[i]*100;continue}
    values[i]=NO_PRICE;
    const {custom,local,list:card,daily}=prices[dim[i]];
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
    if(card&&!card.plan){
      const tiers=tiersAt(card,time[i]);
      // A daily aggregate cannot establish any individual request's tier.
      const context=daily?0:input[i]+read[i]+write[i];
      let tier=tiers[0];
      for(let j=1;j<tiers.length&&tiers[j].min<=context;j++)tier=tiers[j];
      const [a,b,c,d]=tier.rates;
      if((read[i]&&c==null)||(write[i]&&d==null))continue;
      // Rates have at most four decimal places. Use integer hundredths of a
      // PRICE_UNIT throughout, then round just once per recorded row.
      const cost=input[i]*Math.round(a*10000)+output[i]*Math.round(b*10000)+
        read[i]*Math.round(c*10000)+write[i]*Math.round(d*10000);
      values[i]=Math.round(cost/100);
      origins[i]=tier.min?9:card.peak?10:card.intro&&tiers===card.tiers?11:8;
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
