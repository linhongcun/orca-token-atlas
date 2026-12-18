import {botLabels} from './bridge.js';

// UI values are numeric slots, as for models and sources. Only the opaque
// persistent ID is used to match a selection across snapshots or a rename.
export function botIndex({bots, dims}) {
  const labels=botLabels(bots);
  const ids=[...labels.keys(),null];
  const names=[...labels.values(),'未归属'];
  const unknown=labels.size;
  const slots=new Map(ids.map((id,i)=>[id,i]));
  const byDim=Uint32Array.from(dims,d=>slots.get(d[5])??unknown);
  const enabled=unknown>0;
  function matches(slot,key,picks) {
    if(key==='all')return true;
    if(key==='assigned')return slot!==unknown;
    return key==='multi'?picks.includes(slot):slot===Number(key);
  }
  function restore(previous,key,picks) {
    if(!enabled||key==='all')return {key:'all',picks:[]};
    if(key==='assigned')return {key,picks:[]};
    const keep=(key==='multi'?picks:[Number(key)])
      .map(i=>slots.get(previous.ids[i])).filter(i=>i!==undefined);
    return keep.length>1?{key:'multi',picks:keep}:{key:keep.length?String(keep[0]):'all',picks:[]};
  }
  return {enabled,ids,names,unknown,byDim,matches,restore};
}
