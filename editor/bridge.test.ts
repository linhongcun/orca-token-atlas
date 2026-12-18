import { assert, mockEditorHost, test } from 'orca/testing'
import { block, watch, restoreHistory, botLabels, validDimensions } from './bridge.js'

test('Bot names are distinct, reserved labels stay free, suffixes are stable across reordered snapshots',()=>{
  const bots=[['bot-b','运维'],['bot-a','运维'],['bot-c','运维 · 1'],['bot-d','未归属'],['bot-e','全部 Bot'],['bot-f','其他']]
  const labels=botLabels(bots)
  assert.deepEqual([...labels.keys()],bots.map(([id])=>id))
  assert.deepEqual([...labels.values()],['运维 · 3','运维 · 2','运维 · 1','未归属 · 1','全部 Bot · 1','其他 · 1'])
  const reversed=botLabels(bots.slice().reverse())
  for(const [id,name] of labels)assert.equal(reversed.get(id),name)
  assert.equal(botLabels().size,0)
})

test('Bot links are optional but every link must resolve to one registered id',()=>{
  const dim=[0,'model','','正常','本地会话']
  const legacy={sources:['Codex'],dims:[dim]}
  const current={...legacy,dims:[dim,[...dim,'bot-abc']],bots:[['bot-abc','研发']]}
  assert.equal(validDimensions(legacy),true)
  assert.equal(validDimensions(current),true)
  for(const bots of [undefined,null,{},[],[['bot-other','研发']],[['bot-abc','研发'],['bot-abc','测试']],
    [['bot-abc','  ']],[['bot-abc',42]],[['bot-abc','研发','private']],[['bot-abc','a'.repeat(513)]]]){
    assert.equal(validDimensions({...current,bots}),false)
  }
  for(const id of ['','../id','a'.repeat(97),42]){
    assert.equal(validDimensions({...current,bots:[[id,'研发']],dims:[[...dim,id]]}),false)
  }
})

test('Only the snapshot is extracted, never the surrounding HTML', () => {
  const tag = '<script type="application/octet-stream" id="snapshot">'
  assert.equal(block('<script>throw 1</script>'+tag+'YQ==</script>'), 'YQ==')
  assert.throws(() => block(tag+'<img src=x></script>'))
  assert.throws(() => block('<html></html>'))
})

test('Read current document and receive external changes without editing', async () => {
  const host = mockEditorHost({ text: 'initial' })
  const history: string[] = []
  const doc = await watch((v: string) => history.push(v))
  try {
    host.replace('new')
    await host.flush()
    assert.deepEqual(history, ['initial','new'])
    assert.equal(host.edits.length, 0)
  } finally {
    doc.dispose()
    host.dispose()
  }
})

test('Replace a day including equal timestamps, remap retained indexes and reject stale bases',()=>{
  const start=29*86400+57600
  const header={begin:57600,at:start+6,n:2,dims:[[0,'A'],[0,'B']]}
  const columns=Array.from({length:10},()=>Uint32Array.of(10,20))
  columns[0]=Uint32Array.of(start+5,start-1)
  columns[1]=Uint32Array.of(0,1)
  columns[8]=Uint32Array.of(1,2)
  const previous={header,columns}
  const remap={skip:1,dims:[1,0],sessions:[0,2,1]}
  const fresh=columns.map(()=>Uint32Array.of(30,40))
  fresh[0]=Uint32Array.of(start+5,start+5)
  fresh[1]=Uint32Array.of(1,1)
  fresh[8]=Uint32Array.of(2,1)
  const patch={header:{...header,remap},columns:fresh}
  const merged=restoreHistory(previous,patch)
  assert.deepEqual(Array.from(merged.columns[1]),[1,1,0])
  assert.deepEqual(Array.from(merged.columns[8]),[2,1,1])
  assert.deepEqual(Array.from(merged.columns[9]),[30,40,20])
  assert.equal(merged.header.n,3)
  assert.equal('remap' in merged.header,false)
  assert.equal(columns[9][0],10)
  remap.skip=2
  assert.throws(()=>restoreHistory(previous,patch))
  remap.skip=1
  remap.sessions.pop()
  assert.throws(()=>restoreHistory(previous,patch))
})
