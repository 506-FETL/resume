import {
  dashboardFields,
  dashboardPreviewFields,
  dashboardOrder,
} from '../../src/modules/workspace/contracts/dashboard-query.js'

export async function lookup(
  send: typeof fetch,
  base: URL,
  key: string,
  owner: string,
  authorization: string,
  preview: boolean,
  signal: AbortSignal,
) {
  const url = new URL('/rest/v1/dashboard_resume_cards', base)

  url.search = new URLSearchParams({
    select: preview ? dashboardPreviewFields : dashboardFields,
    user_id: 'eq.' + owner,
    order: dashboardOrder,
    limit: '2',
  }).toString()

  try {
    const result = await send(url, {
      headers: { apikey: key, authorization, prefer: 'count=exact' },
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.any([signal, AbortSignal.timeout(3500)]),
    })

    if (!result.ok) return null

    const total = result.headers.get('content-range')?.match(/\/(\d+)$/)?.[1]
    const count = Number(total)
    const data = await result.json()

    if (
      !Number.isSafeInteger(count) ||
      !Array.isArray(data) ||
      data.length !== Math.min(count, 2)
    )
      return null

    return { data, count }
  } catch {
    // 只让列表退回原查询，不能让已轮换的会话一并失败。
    return null
  }
}
