import test from 'node:test'
import assert from 'node:assert/strict'
import {installationKey} from '../local.mjs'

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
