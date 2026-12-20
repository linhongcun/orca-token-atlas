// Only launch the bundled reader, or the fixed Orca CLI to show our own views.
import {execFile} from 'node:child_process';
import {randomBytes, createHash} from 'node:crypto';
import {homedir, tmpdir} from 'node:os';
import {mkdir,readFile,rename,writeFile,unlink,stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {basename,dirname,isAbsolute,join} from 'node:path';
import {promisify} from 'node:util';
import * as zlib from 'node:zlib';
import {nativeKey,nativeReaders,selectedReaders} from './sources.mjs';
import {unpack} from './usage.mjs';

const run=promisify(execFile);
const cli='/Applications/Orca.app/Contents/Resources/bin/orca';
const reader=fileURLToPath(new URL('./collect.py',import.meta.url));
const env={HOME:homedir(),TMPDIR:tmpdir(),PATH:'/usr/bin:/bin:/usr/sbin:/sbin',LANG:'en_US.UTF-8'};
// The worker API in Orca 1.4.313 has no pluginKey. Installed workers live at
// plugins/<publisher>.token-atlas/<digest>/, while dev folders use "local".
export function installationKey(file){
  const directory=dirname(file), parent=dirname(directory), key=basename(parent);
  return basename(dirname(parent))==='plugins' && /^[a-f0-9]{64}$/.test(basename(directory))
    && /^[a-z0-9][a-z0-9_-]*\.token-atlas$/i.test(key) ? key : 'local.token-atlas';
}
const pluginKey=installationKey(fileURLToPath(import.meta.url));
const profile=process.env.ORCA_USER_DATA_PATH || join(homedir(),'Library','Application Support','orca');
// Keep local installations compatible and separate caches across publishers.
const scopeKey=pluginKey==='local.token-atlas'?profile:JSON.stringify([profile,pluginKey]);
const hash=createHash('sha256').update(scopeKey).digest('hex').slice(0,16);
const dir=join(homedir(),'Library','Application Support','Token Atlas','Orca',hash);
const tag='Token Atlas · Live Dashboard v1\n';

export function localFiles(root=dir){
  const salt=randomBytes(32).toString('hex');
  const cache=scope=>{
    if(!nativeReaders(scope))throw Error('source');
    return join(root,'usage-'+scope+'.gz');
  };
  return {
    async load(scope){
      const file=cache(scope);
      try{
        if((await stat(file)).size>64*1024*1024)throw Error('size');
        const bytes=await readFile(file),data=unpack(bytes);
        if(!data.header.n)throw Error('empty');
        // Never expose records copied under another set of reader grants.
        const {native,agents,dims}=data.header;
        const readers=selectedReaders(native);
        if(!Array.isArray(native) || nativeKey(readers)!==scope || readers.length!==native.length ||
          (!readers.includes('cursor') && agents.includes('Cursor')) ||
          (!readers.includes('ccswitch') && dims.some(d=>d[3]==='日汇总')))throw Error('scope');
        return {data,bytes};
      }catch(e){if(e.code==='ENOENT')return null;throw e}
    },
    async save(scope,bytes){
      const file=cache(scope),tmp=file+'.'+randomBytes(8).toString('hex');
      await mkdir(root,{recursive:true,mode:0o700});
      await writeFile(tmp,bytes,{mode:0o600,flag:'wx'});
      try{await rename(tmp,file)}catch(e){await unlink(tmp).catch(()=>{});throw e}
    },
    async scan(scope,days,signal,force=false){
      const native=nativeReaders(scope);
      if(!native||![1,30,365].includes(days))throw Error('invalid');
      if(process.platform!=='darwin')throw Object.assign(new Error('platform'),{publicMessage:'此版本仅支持 macOS。'});
      if(!isAbsolute(profile))throw Object.assign(new Error('profile'),{publicMessage:'无法定位 Orca 数据目录。'});
      const args=['-I','-B',reader,'--days',String(days),'--native',...native];
      if(force)args.push('--force');
      try{
        const {stdout}=await run('/usr/bin/python3',args,{signal,timeout:days===365?600000:240000,maxBuffer:88*1024*1024,
          encoding:'utf8',env:{...env,ATLAS_SESSION_SALT:salt,ORCA_USER_DATA_PATH:profile,
            ATLAS_INDEX_DIR:root,ATLAS_NODE:typeof zlib.createZstdDecompress==='function'?process.execPath:''}});
        return unpack(Buffer.from(stdout,'base64'));
      }catch(e){
        const line=String(e.stderr||'').trim();
        const msg=e.code==='ENOENT'||/xcode-select|developer tools|xcrun:/i.test(line)?'请安装 Apple 命令行工具，确保系统 Python 3 可运行。':e.killed?'本次采集超时，请稍后重试。':
            /^[\u4e00-\u9fffA-Za-z0-9 ，。·]{1,100}。$/u.test(line)?line:'无法读取用量，请检查所选来源和权限。';
        throw Object.assign(new Error('scan'),{publicMessage:msg});
      }
    },
    async open(kind){
      const args=['plugin','open',pluginKey];
      if(kind==='dashboard'){
        // Only this marker is in the dashboard folder. No snapshots in projects or documents.
        const folder=join(root,'Token Atlas'),file=join(folder,'Token Atlas.token-atlas');
        await mkdir(folder,{recursive:true,mode:0o700});
        try{await writeFile(file,tag,{mode:0o600,flag:'wx'})}catch(e){
          if(e.code!=='EEXIST'||(await readFile(file,'utf8'))!==tag)throw e;
        }
        args.push('--editor',file);
      }else args.push('--panel','usage');
      const {stdout}=await run(cli,[...args,'--json'],{timeout:15000,maxBuffer:262144,env:{
        ...env,...(profile?{ORCA_USER_DATA_PATH:profile}:{})}});
      if(!JSON.parse(stdout).ok)throw Error('open');
    }
  };
}
