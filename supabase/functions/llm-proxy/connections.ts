import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.103.0'
import { readBoundedJson } from '../shared/http/bounded-json.ts'
import type { RequestContext } from '../shared/http/request-context.ts'
import {
  ConnectionError,
  personalProfile,
  readConnection,
} from '../shared/ai-connection.ts'
import {
  completionParameters,
  type ModelProfile,
} from '../shared/model-profile.ts'

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/iu
const modelId = /^[\w./:@+-]{1,160}$/u

export async function testConnection(
  profile: ModelProfile,
  apiKey: string,
  signal: AbortSignal,
  fetcher = fetch,
) {
  for (const model of new Set([profile.assistant, profile.importModel])) {
    const response = await fetcher(profile.completions, {
      method: 'POST',
      redirect: 'error',
      signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + apiKey,
      },
      body: JSON.stringify({
        model,
        stream: false,
        ...completionParameters(model, profile.deepseek ? 16 : 512),
        ...(profile.deepseek && { thinking: { type: 'disabled' } }),
        messages: [{ role: 'user', content: 'Reply with OK.' }],
      }),
    })

    if (!response.ok) {
      await response.body?.cancel()

      const failure: Record<number, string> = {
        401: 'API Key 无效',
        403: '没有访问权限',
        402: '账户余额不足',
        404: '找不到模型或接口',
        429: '请求过于频繁或额度不足',
      }

      throw new ConnectionError(
        model + ' · ' + (failure[response.status] ?? '服务商拒绝了测试请求'),
      )
    }

    const result = (await readBoundedJson(response.body, 64000, signal)) as {
      choices?: { message?: { content?: unknown }; finish_reason?: string }[]
    }

    const choice = result?.choices?.[0]

    if (
      choice?.finish_reason !== 'stop' ||
      typeof choice.message?.content !== 'string' ||
      !choice.message.content.trim()
    )
      throw new ConnectionError(model + ' 未返回完整回复。')
  }
}

export async function changeConnection(
  admin: SupabaseClient,
  userId: string,
  request: Request,
  context: RequestContext,
) {
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(35000)])

  const body = (await readBoundedJson(request.body, 8192, signal).catch(
    () => null,
  )) as Record<string, unknown> | null

  const field = (key: string) =>
    typeof body?.[key] === 'string' ? body[key].trim() : ''

  const id = field('id'),
    action = field('action'),
    revision = field('revision')

  if (
    !uuid.test(id) ||
    !['save', 'delete', 'activate', 'platform'].includes(action) ||
    (!uuid.test(revision) && !(action === 'save' && body?.revision === null))
  )
    throw new ConnectionError('连接信息无效。')

  const args: Record<string, unknown> = {
    p_user_id: userId,
    p_action: action,
    p_id: id,
    p_revision: revision || null,
  }

  if (action === 'save') {
    const config = {
      name: field('name'),
      base_url: field('base_url').replace(/\/+$/, ''),
      model: field('model'),
      fast_model: field('fast_model'),
    }

    if (
      !config.name ||
      config.name.length > 60 ||
      !modelId.test(config.model) ||
      (config.fast_model && !modelId.test(config.fast_model))
    )
      throw new ConnectionError('请检查名称和模型 ID。')

    const profile = personalProfile(config)
    let key = field('apiKey')

    if (!key && revision) {
      const previous = await readConnection(admin, userId, id)

      if (
        previous?.revision !== revision ||
        previous.base_url !== config.base_url
      )
        throw new ConnectionError('连接已变更，请重新输入 API Key。', 409)

      key = previous.api_key
    }
    if (!/^[!-~]{1,2048}$/u.test(key))
      throw new ConnectionError('请输入有效的 API Key。')

    try {
      await testConnection(profile, key, signal)
    } catch (error) {
      if (error instanceof ConnectionError) throw error

      throw new ConnectionError('连接测试失败，请检查服务地址或稍后重试。', 502)
    }

    args.p_config = config
    args.p_key = field('apiKey') || null
  }

  const { error } = await admin.rpc('write_ai_connection', args)

  if (error) {
    if (error.code === 'P0001' || error.code === '23505')
      throw new ConnectionError('连接已变更，请刷新后重试。', 409)

    throw new ConnectionError('无法保存连接，请稍后重试。', 503)
  }

  return context.json({ ok: true })
}
