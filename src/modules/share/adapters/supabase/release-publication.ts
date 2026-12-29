import supabase from '@/lib/transport/supabase/client'
import {
  ShareChangeUnconfirmed,
  SharePublishTimeout,
  ShareSettingsConflict,
  type PublicationScope,
} from '../../contracts/publication'
import { confirmsVersion } from '../../domain/receipt'
import { toShareVersionSourcePatch } from '../../domain/version-source'
import type {
  ResolvedResumeShareRelease,
  ResumeShareRecord,
} from '../../contracts/share.types'
import { getResumeShareRecord } from './records'

export const SHARE_PUBLISH_TIMEOUT_MS = 15_000

const sharePublishRequests = new Map<
  string,
  { intent: string; request: Promise<ResumeShareRecord> }
>()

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
  const source = toShareVersionSourcePatch(release.source)

  return {
    p_version_id: release.versionId,
    p_snapshot: release.snapshot,
    p_template_manifest: release.templateManifest,
    p_display_name: release.displayName,
    p_source_kind: source.source_kind,
    p_source_version_id: source.source_version_id,
    p_source_version_no: source.source_version_no,
    p_source_version_label: source.source_version_label,
    p_source_version_created_at: source.source_version_created_at,
    p_anchor_document: release.commentAnchorDocument,
    p_document_hash: release.commentDocumentHash,
    p_projection_reference_date: release.projectionReferenceDate,
    p_expected_document_revision: release.documentRevision,
  }
}

async function performResumeShareReleasePublish(
  share: ResumeShareRecord,
  release: ResolvedResumeShareRelease,
  scope: PublicationScope,
): Promise<ResumeShareRecord> {
  const shareId = share.id
  const controller = new AbortController()
  let timedOut = false

  const timeoutId = globalThis.setTimeout(() => {
    timedOut = true
    controller.abort()
  }, SHARE_PUBLISH_TIMEOUT_MS)

  try {
    scope.assertCurrent()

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
    if (error) throw error

    scope.assertCurrent()

    const receipt =
      Array.isArray(data) && data.length === 1 ? data[0] : undefined

    if (!receipt?.release_id || !Number.isSafeInteger(receipt.release_no))
      throw new Error('未收到有效的分享发布回执，请刷新核实')

    const record = await getResumeShareRecord(shareId, controller.signal).catch(
      (cause) => {
        scope.assertCurrent()

        if (cause?.code === 'PGRST116') throw new ShareSettingsConflict()

        throw new ShareChangeUnconfirmed(cause)
      },
    )

    scope.assertCurrent(record.user_id)

    if (record.settings_revision !== share.settings_revision + 1)
      throw new ShareSettingsConflict()

    if (
      record.id !== shareId ||
      record.user_id !== scope.ownerId ||
      record.currentReleaseId !== receipt.release_id ||
      record.currentRelease.releaseNo !== receipt.release_no ||
      !confirmsVersion(record, release)
    )
      throw new Error('分享当前版本与发布回执不一致，请刷新核实')

    return record
  } catch (error) {
    throw toPublishError(error, timedOut)
  } finally {
    globalThis.clearTimeout(timeoutId)
  }
}

/** 原子创建不可变 release，并切换分享链接的 current release 指针。 */
export function publishResumeShareRelease(
  share: ResumeShareRecord,
  release: ResolvedResumeShareRelease,
  scope: PublicationScope,
): Promise<ResumeShareRecord> {
  const shareId = share.id

  const intent = JSON.stringify([
    share.settings_revision,
    scope.ownerId,
    scope.generation,
    toShareReleaseRpcParameters(release),
  ])

  const pending = sharePublishRequests.get(shareId)

  if (pending) {
    if (pending.intent === intent) return pending.request

    return Promise.reject(new Error('该链接有其他发布正在进行，请稍后重试'))
  }

  const request = performResumeShareReleasePublish(
    share,
    release,
    scope,
  ).finally(() => sharePublishRequests.delete(shareId))

  sharePublishRequests.set(shareId, { intent, request })

  return request
}
