import { getDatabaseFunctionUrl } from '@/lib/transport/supabase/edge-functions'

export interface ShareRequestOptions {
  refresh?: boolean
  knownContentRevision?: string
  accessToken?: string
  signal?: AbortSignal
}

export async function requestSharedResume(
  token: string,
  password: string | undefined,
  options: ShareRequestOptions,
) {
  return fetch(getDatabaseFunctionUrl('resume-share'), {
    method: 'POST',
    signal: options.signal,
    cache: 'no-store',
    // 匿名 JSON 正文用 CORS 简单请求发送，避免冷访问先等待 OPTIONS。
    headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
    body: JSON.stringify({
      token,
      knownContentRevision: options.knownContentRevision,
      accessToken: options.accessToken,
      ...(password ? { password } : {}),
      ...(options.refresh ? { refresh: true } : {}),
    }),
  })
}
