import { ExperienceSourceError } from '../../contracts/types'
import supabase from '@/lib/transport/supabase/client'
import { getDatabaseFunctionUrl } from '@/lib/transport/supabase/edge-functions'

export async function request<T>(
  input: Record<string, unknown>,
  options: {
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

  let body: string | FormData = JSON.stringify(input)

  if (options.file) {
    const form = new FormData()

    form.set('input', body)
    form.set('file', options.file)
    body = form
  }

  let response: Response

  try {
    response = await fetch(getDatabaseFunctionUrl('experience-sources'), {
      method: 'POST',
      headers: {
        ...(!options.file && { 'Content-Type': 'application/json' }),
        Authorization: `Bearer ${session.access_token}`,
        apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
      },
      body,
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
      response.status >= 500 ? 'unknown' : 'rejected',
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
