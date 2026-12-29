import { ExperienceSourceError } from '../../contracts/types'
import supabase from '@/lib/transport/supabase/client'
import { getDatabaseFunctionUrl } from '@/lib/transport/supabase/edge-functions'

export async function request<T>(
  input: Record<string, unknown>,
  options: {
    ownerId?: string
    file?: File
    signal?: AbortSignal
    download?: boolean
  } = {},
): Promise<T> {
  const { data, error } = await supabase.auth.getSession()
  const session = data.session

  options.signal?.throwIfAborted()

  if (error || !session)
    throw new ExperienceSourceError('请先登录后使用职业档案。', 'unauthorized')

  if (options.ownerId && session.user.id !== options.ownerId)
    throw new ExperienceSourceError(
      '账号已切换，请重新操作。',
      'account_changed',
    )

  const form = new FormData()

  form.set('input', JSON.stringify(input))

  if (options.file) form.set('file', options.file)

  let response: Response

  try {
    response = await fetch(getDatabaseFunctionUrl('experience-sources'), {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${session.access_token}`,
        apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
      },
      body: form,
      signal: options.signal,
    })
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === 'AbortError')
      throw cause

    throw new ExperienceSourceError(
      '请求结果暂未确认，请重试。',
      'network',
      'unknown',
    )
  }

  if (!response.ok) {
    const detail = await response.json().catch(() => null)

    throw new ExperienceSourceError(
      detail?.error ?? '职业档案暂时无法读取，请稍后重试。',
      detail?.code ?? 'unavailable',
      response.status >= 500 || detail?.code === 'operation_pending'
        ? 'unknown'
        : 'rejected',
      detail?.code === 'source_name_conflict' &&
        typeof detail.currentName === 'string'
        ? detail.currentName
        : undefined,
    )
  }

  try {
    return (await (options.download ? response.blob() : response.json())) as T
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError')
      throw error

    throw new ExperienceSourceError(
      '请求结果暂未确认，请重试。',
      'network',
      'unknown',
    )
  }
}
