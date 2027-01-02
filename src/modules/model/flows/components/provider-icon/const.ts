import { providers } from '@/modules/model/contracts/connections'
import deepseek from './icons/deepseek-color.svg'
import openai from './icons/openai.svg'
import openrouter from './icons/openrouter-color.svg'

const brands: Record<string, { src: string; style: string; keys: string }> = {
  DeepSeek: {
    src: deepseek,
    style: '',
    keys: 'https://platform.deepseek.com/api_keys',
  },
  OpenAI: {
    src: openai,
    style: 'dark:invert',
    keys: 'https://platform.openai.com/api-keys',
  },
  OpenRouter: {
    src: openrouter,
    keys: 'https://openrouter.ai/settings/keys',
    style: 'rounded-[22%] bg-zinc-950 p-[0.12em]',
  },
}

export const providerOptions = providers.map((item) => ({
  ...item,
  brand: brands[item.name],
}))
