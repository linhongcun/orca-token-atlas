import { assert, test } from 'orca/testing'
import { appearanceController } from './appearance.js'

test('Light and dark can follow Orca or stay pinned across host changes', async () => {
  const paints: string[] = []
  const c=appearanceController({scheme:'dark', paint:(mode:string,theme:string)=>paints.push(mode+'/'+theme)})
  c.hostChanged('light')
  await c.choose('dark')
  c.hostChanged('dark')
  c.hostChanged('light')
  await c.choose('auto')
  c.received('light')
  c.hostChanged('dark')
  c.received('invalid')
  c.received('auto')
  assert.deepEqual(paints,['auto/dark','auto/light','dark/dark','auto/light','light/light','auto/dark'])
})

test('A rejected preference change restores the last persisted choice', async () => {
  const paints: string[] = []
  const c=appearanceController({scheme:'light', paint:(mode:string)=>paints.push(mode),
    save:async(mode:string)=>({ok:mode==='dark',appearance:mode}), onError:()=>paints.push('failed')})
  const first=c.choose('dark')
  c.received('auto')
  const last=c.choose('light')
  await Promise.all([first,last])
  assert.deepEqual(paints,['auto','dark','light','dark','failed'])
})
