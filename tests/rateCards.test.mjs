import test from 'node:test'
import assert from 'node:assert/strict'
import {catalog,lookupCard,tiersAt} from '../editor/rateCards.js'
import {quoteRows,NO_PRICE,UNQUOTED} from '../editor/pricing.js'
import {providerName} from '../editor/providers.js'

const at=s=>Date.parse(s+'Z')/1000
function quote(name,{i=0,o=0,c=0,w=0,day='2026-12-20',status='正常',raw=UNQUOTED,manual}={}){
  const h={n:1,native:['agy'],agents:['Antigravity CLI'],dims:[[0,name,'',status,status==='日汇总'?'CC Switch':'本地会话']]}
  const columns=[at(day),0,i,o,c,w,0,0,0,raw].map(v=>new Uint32Array([v]))
  const q=quoteRows(h,columns,manual?new Map([[name,manual]]):new Map())
  return [q.values[0],q.origins[0]]
}

test('All price cards have identifiable brands, unique aliases and exact nonnegative rates',()=>{
  assert.ok(catalog.length>=100)
  for(const card of catalog){
    assert.ok(providerName(card.name),card.name)
    assert.equal(lookupCard(card.name),card)
    for(const id of card.aliases)assert.equal(lookupCard(id),card)
    for(const ts of [at('2026-11-01'),at('2026-12-20'),at('2027-01-12')]){
      let prev=-1
      const levels=tiersAt(card,ts)
      assert.equal(levels[0].min,0)
      for(const {min,rates} of levels){
        assert.ok(min>prev && Number.isSafeInteger(min));prev=min
        assert.equal(rates.length,4)
        rates.forEach((r,j)=>assert.ok((r===null && j>=2)||
          (Number.isFinite(r)&&r>=0&&Number(r.toFixed(4))===r),card.name))
      }
    }
  }
})

test('Claude 5.6 standard rates cover API IDs, display names and daily rollups',()=>{
  for(const [family,rates] of [['Opus',[4,20,.2,5]],['Sonnet',[2,10,.1,2.5]]]){
    const name='Claude '+family+' 5.6', id='claude-'+family.toLowerCase()+'-5-6'
    assert.equal(lookupCard(id),lookupCard(name))
    assert.equal(lookupCard(id.replace('5-6','5.6')),lookupCard(name))
    assert.equal(providerName(name),'Anthropic')
    for(const [j,field] of ['i','o','c','w'].entries()){
      assert.deepEqual(quote(id,{[field]:1e6}),[rates[j]*1e8,8],id+' '+field)
    }
    assert.deepEqual(quote(name,{status:'日汇总',i:1000,o:200,c:3000,w:400}),
      [family==='Opus'?1060000:530000,8])
    assert.deepEqual(quote(id,{i:100,raw:0}),[0,0])
    assert.deepEqual(quote(name,{i:100,manual:[1e6,0,0,0]}),[10000,1])
    assert.deepEqual(quote(id+'-fast',{i:100}),[NO_PRICE,0])
  }
})

test('Long context tiers use the complete request, with exact inclusive boundaries',()=>{
  for(const [name,limit,baseI,baseO,longI,longO] of [
    ['Claude Haiku 5.5',100000,10,50,50,250],
    ['Grok 4.7',199999,200,600,400,1200],
    ['Grok 4.7 Fast',199999,400,1200,600,1800],
    ['Gemini 3.1 Pro Preview',200000,200,1200,400,1800],
    ['GPT-6 Luna',272000,10,50,20,75],
    ['MiniMax M3',512000,30,120,60,240]
  ]){
    assert.deepEqual(quote(name,{i:limit,o:1}),[limit*baseI+baseO,8],name)
    assert.deepEqual(quote(name,{i:limit+1,o:1}),[(limit+1)*longI+longO,9],name)
    assert.deepEqual(quote(name,{i:limit+1,o:1,status:'日汇总'}),[(limit+1)*baseI+baseO,8],name)
  }
  assert.deepEqual(quote('claude-haiku-5-5',{i:99999,c:1,w:1,o:1}),[Math.round(99999*50+5+62.5+250),9])
  assert.deepEqual(quote('grok-4.5',{i:199999,c:1,o:1}),[80000860,9])
})

test('Named prices and aliases are applied to historic labels and daily usage',()=>{
  const m=1e6
  for(const [name,total] of [
    ['Claude Fable 5',7350000000],['Claude Haiku 4.5',735000000],
    ['Kimi K3',2130000000],['k3',2130000000],['qwen4-max',795000000]
  ])assert.deepEqual(quote(name,{i:m,o:m,c:m,w:m,status:'日汇总'}),[total,8],name)
  assert.deepEqual(quote('kimi-k3.1-pro-highspeed',{c:m}),[20000000,8])
  assert.deepEqual(quote('mistral-5-0-nano',{c:m}),[1250000,8])
  assert.deepEqual(quote('GLM-5.3',{i:m,o:m,c:m}),[606000000,8])
  assert.deepEqual(quote('GPT-5 Codex',{i:m,o:m,c:m}),[1137500000,8])
  assert.deepEqual(quote('deepseek-v4-pro',{i:m,o:m,c:m}),[532400000,10])
  assert.deepEqual(quote('Gemini 4 Hydrogen Tiered High',{i:m,o:m,c:m}),[907500000,8])
  assert.deepEqual(quote('claude-ocx-native--gpt-5.6-terra',{i:1}),[200,8])
  assert.deepEqual(quote('swe-2.1-ultrafast',{i:1}),[500,8])
  assert.deepEqual(quote('glm-4.7-flash',{i:100}),[0,8])
})

test('Calendar changes apply to each timestamp, not to the snapshot date',()=>{
  assert.deepEqual(quote('Gemini 4 Argon Trial',{day:'2026-11-30',i:1}),[200,11])
  assert.deepEqual(quote('Gemini 4 Argon Trial',{day:'2026-12-01',i:1}),[400,8])
  assert.deepEqual(quote('Gemini 3.8 Flash',{day:'2026-12-31',i:1}),[75,8])
  assert.deepEqual(quote('Gemini 3.8 Flash',{day:'2027-01-01',i:1}),[150,8])
  assert.deepEqual(quote('Gemini 4 Neon',{day:'2027-01-11',w:1}),[NO_PRICE,0])
  assert.deepEqual(quote('Gemini 4 Neon',{day:'2027-01-12',w:1}),[375,8])
})

test('Unpublished rates, unmetered requests, recorded prices and manual overrides stay distinct',()=>{
  for(const name of ['Codex Auto Review','GPT-5.3 Codex Spark','Compactor','swe-2-max-lightning',
    'k3-custom','gemini-4-hydrogen-unknown','GPT-5.3 Codex Extra','claude-ocx-test--gpt-5.6-terra'])
    assert.deepEqual(quote(name,{i:100}),[NO_PRICE,0],name)
  assert.deepEqual(quote('GPT-5.5 Pro',{i:1,c:2}),[NO_PRICE,0])
  assert.deepEqual(quote('glm-5.2',{w:1}),[NO_PRICE,0])
  const opts={i:1e6,manual:[8e6,0,0,0]}
  assert.deepEqual(quote('glm-5.2',opts),[800000000,1])
  assert.deepEqual(quote('glm-5.2',{...opts,status:'仅请求'}),[NO_PRICE,0])
  assert.deepEqual(quote('glm-5.2',{...opts,raw:0}),[0,0])
  assert.deepEqual(quote('glm-5.2',{...opts,raw:133}),[13300,0])
})
