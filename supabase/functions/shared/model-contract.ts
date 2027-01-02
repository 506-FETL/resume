export const UPSTREAM_TIMEOUT_MS = 120_000

export const ATS_SYSTEM_MARKER = 'ATS 简历评估引擎'

export const ANALYSIS_COST = 3

export const providers = [
  {
    name: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com',
    model: 'deepseek-v4-pro',
    fastModel: 'deepseek-flash',
  },
  {
    name: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-6-luna',
    fastModel: '',
  },
  {
    name: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: '',
    fastModel: '',
  },
]

export interface AiConnection {
  id: string
  revision: string
  name: string
  base_url: string
  model: string
  fast_model: string
  active: boolean
}

export type ConnectionChange =
  | { action: 'activate' | 'delete' | 'platform'; id: string; revision: string }
  | {
      action: 'save'
      id: string
      revision: string | null
      name: string
      base_url: string
      model: string
      fast_model: string
      apiKey: string
    }

export const connectionHeader = 'X-AI-Connection'
