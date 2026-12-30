import supabase from '@/lib/transport/supabase/client'
import {
  ShareChangeUnconfirmed,
  SharePublishTimeout,
  ShareSettingsConflict,
} from '../../contracts/publication'
import type {
  ResolvedResumeShareRelease,
  ResumeShareRecord,
} from '../../contracts/share.types'
import { toRecord } from './records'

export const SHARE_PUBLISH_TIMEOUT_MS = 15_000

export function toPublishError(error: unknown, timedOut: boolean): Error {
  if (timedOut) return new SharePublishTimeout()

  const value = error as {
    code?: string
    name?: string
    message?: string
  } | null

  if (value?.code === '55P03') return new Error('分享链接正在发布，请稍后重试')
  if (
    value?.name === 'TimeoutError' ||
    value?.code === 'PGRST003' ||
    (typeof value?.message === 'string' &&
      value.message.includes('upstream request timeout'))
  )
    return new SharePublishTimeout()
  if (error instanceof Error) return error

  return new Error('发布失败，请稍后重试')
}

export function toShareReleaseRpcParameters(
  release: ResolvedResumeShareRelease,
) {
  return {
    p_version_id: release.versionId,
    p_snapshot: release.snapshot,
    p_template_manifest: release.templateManifest,
    p_display_name: release.displayName,
    p_source_kind: release.source.kind,
    p_anchor_document: release.commentAnchorDocument,
    p_document_hash: release.commentDocumentHash,
    p_projection_reference_date: release.projectionReferenceDate,
    p_expected_document_revision: release.documentRevision,
  }
}

export async function publishResumeShareRelease(
  share: ResumeShareRecord,
  release: ResolvedResumeShareRelease,
): Promise<ResumeShareRecord> {
  const shareId = share.id
  const controller = new AbortController()
  let timedOut = false

  const timeoutId = globalThis.setTimeout(() => {
    timedOut = true
    controller.abort()
  }, SHARE_PUBLISH_TIMEOUT_MS)

  try {
    const { data, error, status } = await supabase
      .rpc('publish_share_revision', {
        p_expected_revision: share.settings_revision,
        ...toShareReleaseRpcParameters(release),
        p_share_id: shareId,
      })
      .abortSignal(controller.signal)

    if (status === 408 || status === 504) throw new SharePublishTimeout()
    if (error?.code === 'P0409')
      throw new ShareSettingsConflict('简历版本已变化，请刷新后重新发布')
    if (error?.code === 'PS409') throw new ShareSettingsConflict()
    if (error && !error.code && (status === 0 || status >= 500))
      throw new ShareChangeUnconfirmed(error)
    if (error) throw error

    const saved = data?.[0]?.record

    if (!saved || saved.id !== shareId || saved.user_id !== share.user_id)
      throw new ShareChangeUnconfirmed()

    return toRecord(saved)
  } catch (error) {
    throw toPublishError(error, timedOut)
  } finally {
    globalThis.clearTimeout(timeoutId)
  }
}
