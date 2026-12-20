import {artwork} from './providerIcons.js'

// These identify the model developer. The calling agent or reseller can differ.
// Only match a family at the start of a model ID, never the source or account.
const families = [
  ['Cursor', /^composer[- ]?\d+(?=$|[- .])/i],
  ['OpenAI', /^(?:gpt(?:[- ]?\d|[- ]oss)|chatgpt(?:[- ]|$)|codex(?=$|[- .])|o[134](?=$|[- .]))/i],
  ['Anthropic', /^claude(?=$|[- .\d])/i],
  ['Google', /^(?:gemini|gemma)(?=$|[- .\d])/i],
  ['Cognition', /^swe[- ]?\d+(?=$|[- .])/i],
  ['DeepSeek', /^deepseek(?=$|[- .\d])/i],
  ['Moonshot AI', /^(?:kimi|moonshot)(?=$|[- .\d])|^k3(?:-256k|\.1-pro(?:-highspeed)?)?$/i],
  ['xAI', /^grok(?=$|[- .\d])/i],
  ['Z.ai', /^(?:chat)?glm(?=$|[- .\d])/i],
  ['Alibaba', /^qwen(?=$|[- .\d])/i],
  ['Meta', /^(?:meta[- ])?llama(?=$|[- .\d])/i],
  ['Mistral AI', /^(?:mistral|mixtral|codestral|devstral|ministral|pixtral)(?=$|[- .\d])/i],
  ['MiniMax', /^minimax(?=$|[- .\d])/i],
  ['ByteDance', /^(?:doubao|豆包)(?=$|[- .\d])/i]
]

export function providerName(model) {
  const id=String(model??'').split('/').pop().trim().replaceAll('_','-')
  if(id==='claude-ocx-native--gpt-5.6-terra')return 'OpenAI'
  if(id==='claude-ocx-xai--grok-4.5')return 'xAI'
  return families.find(([,pattern])=>pattern.test(id))?.[0] || ''
}

// Only fixed local artwork and names from the list above may enter this markup.
// A model name may be user supplied and must never be interpolated here.
export function providerMark(model) {
  const name=providerName(model)
  if(!name)return ''
  const label='模型厂商 · '+name
  return '<i class="brandLogo" title="'+label+'"><svg class="providerMark" data-provider="'+name+
    '" role="img" aria-label="'+label+'" viewBox="0 0 24 24" fill="currentColor" width="16" height="16">'+
    artwork[name]+'</svg></i>'
}
