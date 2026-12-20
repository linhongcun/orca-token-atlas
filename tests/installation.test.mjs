import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile,mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {installationKey,localFiles} from '../local.mjs'

test('Orca only offers refresh and status bar settings',async()=>{
  const manifest=JSON.parse(await readFile(new URL('../orca-plugin.json',import.meta.url),'utf8'))
  assert.deepEqual(manifest.contributes.settings.map(s=>[s.key,s.default]),[['interval',5],['bar','both']])
})

test('The local reader rejects old cache names and invalid tool selections',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'atlas-cache-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const files=localFiles(dir)
  assert.equal(await files.load('native-31'),null)
  for(const scope of ['all','magpie','orca','native','native-0','native-128','native-064','../native-1']){
    await assert.rejects(files.load(scope),/^Error: source$/)
    await assert.rejects(files.save(scope,Buffer.alloc(0)),/^Error: source$/)
    await assert.rejects(files.scan(scope,30,AbortSignal.abort()),/^Error: invalid$/)
  }
})

test('Open the worker’s own Git or local installation, including profiles with spaces',()=>{
  for (const publisher of ['linhongcun','someone-else','local']) {
    const key=publisher+'.token-atlas'
    assert.equal(installationKey('/Example Profile/plugins/'+key+'/'+'a'.repeat(64)+'/local.mjs'), key)
  }
})

test('Development checkouts and unrelated plugin paths stay local',()=>{
  const digest='b'.repeat(64)
  for (const path of ['projects/orca-token-atlas','plugins/other.token-atlas/source',
    'plugins/other.plugin/'+digest, 'plugins/--bad.token-atlas/'+digest,
    'elsewhere/other.token-atlas/'+digest]) {
    assert.equal(installationKey('/'+path+'/local.mjs'),'local.token-atlas')
  }
})
