import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.103.0'
import {
  connectionHeader,
  providers,
  type AiConnection,
} from './model-contract.ts'
import { modelProfile } from './model-profile.ts'

export class ConnectionError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message)
  }
}

export function personalProfile(
  config: Pick<AiConnection, 'base_url' | 'model' | 'fast_model'>,
  allowed = Deno.env.get('MODEL_ALLOWED_BASE_URLS') ?? '',
) {
  const base = config.base_url

  if (
    !providers.some((p) => p.baseUrl === base) &&
    !allowed
      .split(',')
      .map((s) => s.trim().replace(/\/+$/, ''))
      .includes(base)
  )
    throw new ConnectionError('该地址未获站点允许，请检查服务地址。')
  if (!base.startsWith('https://'))
    throw new ConnectionError('请使用 HTTPS 服务地址。')

  const env: Record<string, string> = {
    MODEL_PROTOCOL: base === providers[0].baseUrl ? 'deepseek' : 'openai',
    MODEL_BASE_URL: base,
    MODEL_CHAT: config.model,
    MODEL_FAST: config.fast_model || config.model,
  }

  return modelProfile((name) => env[name])
}

export async function readConnection(
  admin: SupabaseClient,
  userId: string,
  id?: string,
) {
  const { data, error } = await admin.rpc('read_ai_connection', {
    p_user_id: userId,
    p_id: id ?? null,
  })

  if (error) throw new ConnectionError('无法读取 AI 服务，请重试。', 503)

  return data as
    | (Pick<AiConnection, 'revision' | 'base_url' | 'model' | 'fast_model'> & {
        api_key: string
      })
    | null
}

export async function resolveConnection(
  admin: SupabaseClient,
  userId: string,
  request: Request,
) {
  const connection = await readConnection(admin, userId)

  if ((connection?.revision ?? null) !== request.headers.get(connectionHeader))
    throw new ConnectionError('AI 服务已变更，请刷新后重试。', 409)
  if (connection) {
    if (!connection.api_key)
      throw new ConnectionError('请重新配置个人 API Key。')

    return {
      personal: true,
      apiKey: connection.api_key,
      profile: personalProfile(connection),
    }
  }

  const apiKey = Deno.env.get('OPENAI_API_KEY')

  if (!apiKey)
    throw new ConnectionError(
      '平台 AI 服务尚未配置，请在个人中心添加连接。',
      503,
    )

  return {
    personal: false,
    apiKey,
    profile: modelProfile((name) => Deno.env.get(name)),
  }
}
