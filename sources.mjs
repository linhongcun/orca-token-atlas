// Bit positions are persisted in snapshot filenames. Append new readers only.
export const readers = [
  {id:'devin',name:'Devin',detail:'Orca 托管账号和 Devin Local'},
  {id:'codex',name:'Codex',detail:'本地、归档和 Orca 托管会话'},
  {id:'agy',name:'Antigravity CLI',detail:'本地与 Orca 的 CLI 会话'},
  {id:'claude',name:'Claude Code',detail:'本地与 Orca 的项目会话'},
  {id:'pi',name:'Pi',detail:'本地 Agent 会话'},
  {id:'ccswitch',name:'CC Switch 历史补录',detail:'只读 Claude Code 历史日汇总。已读到同日同模型的会话用量时跳过。'},
  {id:'cursor',name:'Cursor',detail:'只读桌面端的本地请求时间、所选模型和会话标识。仅计请求，不估算 Token 或费用。'}
];
export function selectedReaders(value){
  if(!Array.isArray(value))return [];
  return readers.filter(r=>value.includes(r.id)).map(r=>r.id);
}
export function nativeKey(selected){
  return 'native-'+readers.reduce((mask,r,i)=>selected.includes(r.id)?mask|(1<<i):mask,0);
}
export function nativeReaders(scope){
  if(typeof scope!=='string'||!/^native-[1-9][0-9]{0,2}$/.test(scope))return null;
  const mask=Number(scope.slice(7));
  if(mask>=1<<readers.length)return null;
  return readers.filter((r,i)=>mask&(1<<i)).map(r=>r.id);
}
