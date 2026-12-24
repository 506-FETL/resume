import supabase from '@/lib/transport/supabase/client'
import { readImageView } from './canvas'
import type { FileViewTarget } from './render'

export async function readOfficePage(
  target: FileViewTarget,
  signal?: AbortSignal,
) {
  if (!target.sourceId || !target.versionId)
    throw new Error('查看页面需要已保存的资料版本。')

  const {
    data: { session },
  } = await supabase.auth.getSession()

  signal?.throwIfAborted()

  if (!session) throw new Error('请先登录后查看资料。')

  const response = await fetch('/api/experience-file-view', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${session.access_token}`,
      'Content-Type': 'application/json',
    },
    credentials: 'omit',
    body: JSON.stringify(target),
    signal,
  })

  if (!response.ok) {
    const detail = await response.json().catch(() => null)

    throw new Error(detail?.error ?? '暂时无法查看这一页，请重试。')
  }

  const label = decodeURIComponent(
    response.headers.get('x-file-view-label') ?? '',
  )

  const pageCount = Number(response.headers.get('x-file-view-page-count'))

  if (
    !Number.isSafeInteger(pageCount) ||
    pageCount < (target.page ?? 1) ||
    !label ||
    response.headers.get('content-type') !== 'image/png'
  )
    throw new Error('页面渲染服务暂时不可用，请稍后重试。')

  return {
    dataUrl: await readImageView(await response.blob(), false, signal),
    label,
    pageCount,
  }
}
