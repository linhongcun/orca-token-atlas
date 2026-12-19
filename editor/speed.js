// All snapshot durations are in milliseconds. A zero clock means unavailable.
// Sum the matching numerators and denominators separately across requests.
export function speedStats(){
  return {n:0,tokens:0,ms:0,estimatedN:0,estimatedTokens:0,estimatedMs:0}
}

export function addSpeed(s,output,first,duration,status){
  if(status!=='正常'||!Number.isFinite(output)||output<=0||
     !Number.isFinite(first)||!Number.isFinite(duration)||first<0||duration<=first)return s
  // Buffered responses can report hundreds of tokens in just a few ms.
  // Only use a window of at least half a second, including for estimates.
  if(duration<500)return s
  if(first>0&&duration-first>=500){
    s.n++
    s.tokens+=output
    s.ms+=duration-first
  }else{
    s.estimatedN++
    s.estimatedTokens+=output
    s.estimatedMs+=duration
  }
  return s
}

export function speedValue(s,estimated=!s?.n){
  if(estimated)return s?.estimatedN?1000*s.estimatedTokens/s.estimatedMs:NaN
  return s?.n?1000*s.tokens/s.ms:NaN
}

export function speedText(s,estimated=!s?.n){
  const v=speedValue(s,estimated)
  if(!Number.isFinite(v))return '—'
  return (estimated?'≈':'')+(v<0.1?'<0.1':v.toFixed(1))
}

export function speedBasis(s){
  return s?.n?'扣除首字等待':s?.estimatedN?'含等待估算':''
}

export function speedHint(s){
  if(!speedBasis(s))return '暂无有效计时，仅统计有输出且耗时有效的正常请求'
  const n=(s.n||s.estimatedN).toLocaleString('en-US')
  return speedBasis(s)+' · '+n+' 次计时'+(s.n&&s.estimatedN?'，另有 '+s.estimatedN.toLocaleString('en-US')+' 次含等待估算，单独统计':'')
}
