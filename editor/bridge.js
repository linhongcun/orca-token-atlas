// Read only the data block. Never render, import or run the open document as HTML.
export function block(text) {
  const tag = '<script type="application/octet-stream" id="snapshot">';
  const pos = text.indexOf(tag);
  const end = text.indexOf('</script>', pos + tag.length);
  if (pos < 0 || end < 0) throw Error('missing');
  const value = text.slice(pos + tag.length, end).trim();
  if (!value || value.length % 4 || /[^a-zA-Z0-9+/=]/.test(value)) throw Error('encoding');
  return value;
}

export async function watch(show) {
  const session = await orca.document.session();
  session.onReplace(show);
  show(session.value);
  return session;
}

export async function decode(text) {
  return decodeBase64(block(text));
}

// Daily rollups carry request and success counts on the dimension. The
// snapshot's n remains the number of stored rows, including one per rollup.
export function dailyCount(d) {
  return d.length===8 ? d[6] : 0;
}

// Cursor desktop records user submissions. Zero counters in these rows are
// placeholders for missing telemetry, never a measured zero or a free call.
export function requestOnly(d) {
  return d[3]==='仅请求';
}

// Shared by the collector bridge and the editor, including imported snapshots.
export function validDimensions({dims,sources,agents,bots,schema,native}) {
  const ids=new Set();
  const label=s=>typeof s==='string' && s.length<=512;
  if(bots!==undefined) {
    if(!Array.isArray(bots) || bots.length>2048)return false;
    for(const pair of bots){
      if(!Array.isArray(pair) || pair.length!==2)return false;
      const [id,name]=pair;
      if(typeof id!=='string' || !/^[a-zA-Z0-9_-]{1,96}$/.test(id) || ids.has(id) ||
         !label(name) || !name.trim())return false;
      ids.add(id);
    }
  }
  return Array.isArray(dims) && dims.length<=50000 && dims.every(d=>{
    if(!Array.isArray(d)||!Number.isInteger(d[0])||d[0]<0||d[0]>=sources.length)return false;
    if(requestOnly(d)||Array.isArray(native)&&(sources[d[0]]==='Cursor'||agents?.[d[0]]==='Cursor'))
      return requestOnly(d) && schema===2 && d.length===5 && sources[d[0]]==='Cursor' && agents?.[d[0]]==='Cursor' &&
      label(d[1]) && d[1].trim()!=='' && d[2]==='' && d[4]==='本地会话';
    if(d.length===8)return schema===2 && sources[d[0]]==='Claude Code' && agents?.[d[0]]==='Claude Code' &&
      label(d[1]) && d[1].trim()!=='' && d[2]==='' && d[3]==='日汇总' && d[4]==='CC Switch' && d[5]==='' &&
      Number.isInteger(d[6]) && d[6]>0 && d[6]<=0xffffffff &&
      Number.isInteger(d[7]) && d[7]>=0 && d[7]<=d[6];
    return (d.length===5 || (d.length===6 && ids.has(d[5]))) &&
      d.slice(1).every(label) && ['正常','失败','取消'].includes(d[3]);
  });
}

// The midnight marker denotes a past Beijing date. A daily total cannot
// provide timing, session identity or a service quote for one request.
export function validRow(h,c,i) {
  const t=c[0][i], d=h.dims[c[1][i]];
  if(t<h.begin || t>h.at || !d)return false;
  if(requestOnly(d))return !c[2][i] && !c[3][i] && !c[4][i] && !c[5][i] &&
    !c[6][i] && !c[7][i] && c[9][i]===0xffffffff;
  return !dailyCount(d) || ((t+28800)%86400===0 && t+86400<=h.at &&
    !c[6][i] && !c[7][i] && !c[8][i] && c[9][i]===0xffffffff);
}

// Keep the directory order for menus, but number namesakes by stable id. A
// renamed Bot or an actual Bot named “未归属” must never absorb another's usage.
export function botLabels(bots=[]) {
  const reserved=new Set(['未归属','全部 Bot','仅看 Bot','其他']);
  const counts=new Map(),labels=new Map(),next=new Map();
  for(const [id,name] of bots){
    counts.set(name,(counts.get(name)||0)+1);
    labels.set(id,name);
  }
  const taken=new Set([...reserved,...counts.keys()]);
  for(const id of [...labels.keys()].sort()){
    const name=labels.get(id);
    if(!reserved.has(name) && counts.get(name)===1)continue;
    let n=next.get(name)||1;
    while(taken.has(name+' · '+n))n++;
    const value=name+' · '+n;
    taken.add(value);
    labels.set(id,value);
    next.set(name,n+1);
  }
  return labels;
}

// Only a client with the exact previous snapshot may reuse its historical tail.
// D and S index per-version tables; keep the other eight columns byte-for-byte.
export function restoreHistory(previous,prefix) {
  const {header:a,columns:old}=previous;
  const {header:{remap,...header},columns:fresh}=prefix;
  const {skip,dims,sessions}=remap;
  const start=Math.floor((header.at+28800)/86400)*86400-28800;
  const rows=header.n+ a.n-skip;
  if(![29,364].includes((start-header.begin)/86400)||a.begin!==header.begin||a.at<start||header.at<a.at||
    !Number.isSafeInteger(skip)||skip<0||skip>a.n||rows*40>96*1024*1024||
    !Array.isArray(dims)||dims.length!==a.dims.length||!Array.isArray(sessions)||sessions[0]!==0||
    fresh[0][header.n-1]<start||(skip&&old[0][skip-1]<start)||(skip<a.n&&old[0][skip]>=start))
    throw Error('patch base');
  const columns=old.map((col,k)=>{
    const next=new Uint32Array(rows);
    next.set(fresh[k]);
    if(k===1||k===8){
      const map=k===1?dims:sessions;
      for(let i=skip,j=header.n;i<a.n;i++,j++){
        const v=map[col[i]];
        if(!Number.isSafeInteger(v)||v<0||v>=(k===1?header.dims.length:rows+1)||
           (k===8&&col[i]&&!v))throw Error('patch index');
        if(k===1 && requestOnly(a.dims[col[i]])!==requestOnly(header.dims[v]))throw Error('patch type');
        next[j]=v;
      }
    }else next.set(col.subarray(skip),header.n);
    return next;
  });
  return {header:{...header,n:rows},columns};
}

export async function decodeBase64(value) {
  const raw = typeof Uint8Array.fromBase64 === 'function'
    ? Uint8Array.fromBase64(value)
    : Uint8Array.from(atob(value), ch => ch.charCodeAt(0));
  const stream = new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'));
  const chunks = [];
  let bytes = 0;
  const reader = stream.getReader();
  for (;;) {
    const {value,done} = await reader.read();
    if (done) break;
    bytes += value.length;
    if (bytes > 96 * 1024 * 1024) { await reader.cancel(); throw Error('large'); }
    chunks.push(value);
  }
  const buffer = await new Blob(chunks).arrayBuffer();
  const bin = new Uint8Array(buffer), nl = bin.indexOf(10);
  if (nl < 1 || nl > 32 * 1024 * 1024) throw Error('header');
  const header = JSON.parse(new TextDecoder().decode(bin.subarray(0,nl)));
  const {schema,n,begin,at,sources,agents,orca:count,warnings} = header;
  const start = (nl+4)&~3, width = schema === 2 ? 10 : 9;
  const label = s => typeof s === 'string' && s.length <= 512;
  const labels = arr => Array.isArray(arr) && arr.every(label);
  if (![1,2].includes(schema) || !Number.isSafeInteger(n) || n<1 ||
      buffer.byteLength !== start+n*width*4 || !Number.isInteger(at) || !Number.isInteger(begin) ||
      begin<0 || at>0xffffffff || at<begin || at-begin>=365*86400 || (begin+28800)%86400 ||
      !labels(sources) || !sources.length || sources.length > 2048 ||
      (agents!==undefined && (!labels(agents) || agents.length!==sources.length)) ||
      (count!==undefined && (!Number.isInteger(count) || count<0 || count>sources.length)) ||
      (warnings!==undefined && !labels(warnings)) ||
      !validDimensions(header)) throw Error('format');
  const columns = Array.from({length:width}, (_,i)=>new Uint32Array(buffer,start+n*4*i,n));
  for (let i=0; i<n; i++) if (!validRow(header,columns,i)) throw Error('row');
  if (schema===1) columns.push(new Uint32Array(n).fill(0xffffffff));
  return {header,columns};
}
