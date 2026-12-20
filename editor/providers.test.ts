import { assert, test } from 'orca/testing'
import { providerName, providerMark } from './providers.js'

test('Developer is derived from the model family, even through a client prefix',()=>{
  for(const [brand, models] of Object.entries({
    'Cursor':['Composer 2','composer-2.5','Composer 2.5 Fast'],
    'OpenAI':['claude-ocx-native--gpt-5.6-terra','GPT-6.3 Astra','Codex Auto Review','o3-mini','gpt-5.3-codex-spark','proxy/openai/gpt-4o'],
    'Cognition':['SWE-2.1','SWE-2 Flash','swe-2-max-lightning','swe-2-high-lightning'],
    'Google':['Gemini 4 Neon','Gemini 4 Hydrogen Tiered High','google/gemma-3'],
    'Anthropic':['Claude Opus 5.5','devin/claude-fable-5-2'],
    'Moonshot AI':['kimi-k3','k3','k3-256k','k3.1-pro-highspeed','moonshot-v1-8k'], 'DeepSeek':['deepseek-v4-flash','deepseek-flash'],
    'Z.ai':['glm-5.2','ChatGLM3'], 'xAI':['claude-ocx-xai--grok-4.5','grok-4.5'], 'Alibaba':['qwen3.5'],
    'Meta':['meta-llama/Llama-3.3'], 'Mistral AI':['devstral-small'], 'MiniMax':['MiniMax-M2'],
    'ByteDance':['doubao-pro']
  }))for(const model of models){
    assert.equal(providerName(model),brand)
    const mark=providerMark(model)
    assert.equal(mark.includes('data-provider="'+brand+'"'),true)
    assert.equal(mark.includes('<path'),true)
    assert.equal(/href|<script|<image|https?:|url\(/i.test(mark),false)
  }
})

test('Ambiguous aliases, non-calls and unknown families stay unbranded',()=>{
  for(const model of ['Compactor','认证失败 未调用模型','k3-unknown','未知模型','SWE-bench','grokking','not-gpt-4o','openai/other','Claudeish','__proto__','']){
    assert.equal(providerName(model),'')
    assert.equal(providerMark(model),'')
  }
  assert.equal(providerMark('gpt-5-<script>').includes('<script>'),false)
})
