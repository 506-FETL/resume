import { useQuery } from '@tanstack/react-query'
import { workspaceQueryClient } from '@/lib/data/query-client'
import useUserStore from '@/modules/identity/store'
import { resumeChanges } from '@/modules/resume/application/changes'
import type { CommentAccessContext } from '@/modules/review/contracts/protocol'
import type { CommentSourceOption } from '@/modules/review/flows/threads/components/composer/comment-source-selector'
import { snapshotQuery } from '@/modules/template/application/history-snapshot'
import type { PersistedResumeSnapshot } from '@/modules/resume/contracts/schema/persisted'
import { useEffect, useMemo, useState } from 'react'
import { listResumeVersions } from '@/modules/resume/adapters/history/queries/versions'

function historyLabel(
  version: Awaited<ReturnType<typeof listResumeVersions>>[number],
) {
  const name = version.version_name?.trim() || version.milestone_name?.trim()

  return `V${version.version_no}${name ? ` · ${name}` : ''}`
}

export function useCommentReviewMode({
  resumeId,
  workingLabel,
  enabled,
  collaboratorMode = false,
  collaboratorAccess = null,
}: {
  resumeId: string | null
  workingLabel: string
  enabled: boolean
  collaboratorMode?: boolean
  collaboratorAccess?: Extract<
    CommentAccessContext,
    { kind: 'collaborator' }
  > | null
}) {
  const owner = useUserStore((state) => state.currentUser?.id)
  const active = enabled && !!resumeId && !collaboratorMode && !!owner

  const {
    data: versions,
    isLoading: sourcesLoading,
    error: listError,
    refetch,
  } = useQuery(
    {
      queryKey: ['comment-versions', owner, resumeId],
      queryFn: () => listResumeVersions(resumeId!),
      enabled: active,
      refetchOnWindowFocus: 'always',
    },
    workspaceQueryClient,
  )

  const sources = useMemo<CommentSourceOption[]>(
    () => [
      {
        key: 'working',
        kind: 'working',
        label: '当前工作版本',
      },
      ...(collaboratorMode ? [] : (versions ?? []))
        .filter((version) => version.status === 'frozen')
        .map((version) => ({
          key: `history:${version.id}` as const,
          kind: 'history' as const,
          historyVersionId: version.id,
          label: historyLabel(version),
          projectionReferenceDate: version.projection_reference_date,
        })),
    ],
    [versions, collaboratorMode],
  )

  useEffect(() => {
    if (active)
      return resumeChanges.subscribe((userId, kind) => {
        if (userId === owner && kind === 'version') return refetch()
      })
  }, [active, owner, refetch])

  const [requested, setRequested] =
    useState<CommentSourceOption['key']>('working')

  const [review, setReview] = useState<{
    key: CommentSourceOption['key']
    snapshot: PersistedResumeSnapshot
  } | null>(null)

  const target = sources.find((source) => source.key === requested)
  const historyId = target?.kind === 'history' ? target.historyVersionId : null

  const snapshot = useQuery(
    {
      ...snapshotQuery(owner ?? '', resumeId ?? '', historyId ?? 0),
      enabled: historyId !== null,
      retryOnMount: true,
    },
    workspaceQueryClient,
  )

  useEffect(() => {
    setRequested('working')
    setReview(null)
  }, [collaboratorMode, resumeId, owner])

  // 读到所选版本后再一起切换正文与评论，失败时保留原来的审阅内容。
  useEffect(() => {
    if (snapshot.data) setReview({ key: requested, snapshot: snapshot.data })
  }, [requested, snapshot.data])

  const selectSource = (key: CommentSourceOption['key']) => {
    if (key === requested && snapshot.isError) {
      snapshot.refetch()

      return
    }
    if (key === 'working') setReview(null)

    setRequested(key)
  }

  const selected =
    sources.find((source) => source.key === review?.key) ?? sources[0]!

  const deleted = active && !!versions && !target

  const access = useMemo<CommentAccessContext>(() => {
    if (collaboratorMode && collaboratorAccess) return collaboratorAccess
    if (selected.kind === 'history')
      return { kind: 'owner', versionId: selected.historyVersionId }

    return { kind: 'owner', resumeId: resumeId ?? '' }
  }, [collaboratorAccess, collaboratorMode, resumeId, selected])

  return {
    sources,
    sourcesLoading,
    switching: snapshot.isLoading,
    error: deleted
      ? '正在审阅的历史版本已删除，已切回当前工作版本'
      : (snapshot.error?.message ?? listError?.message ?? null),
    selectedKey: selected.key,
    access,
    snapshotOverride: selected.kind === 'history' ? review!.snapshot : null,
    projectionReferenceDate:
      selected.kind === 'history'
        ? selected.projectionReferenceDate
        : undefined,
    sourceLabel: selected.kind === 'working' ? workingLabel : selected.label,
    isWorking: selected.kind === 'working',
    selectSource,
  }
}
