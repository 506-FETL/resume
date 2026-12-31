import { useQuery } from '@tanstack/react-query'
import { workspaceQueryClient } from '@/lib/data/query-client'
import useUserStore from '@/modules/identity/store'
import { resumeChanges } from '@/modules/resume/application/changes'
import type { CommentAccessContext } from '@/modules/review/contracts/protocol'
import type { CommentSourceOption } from '@/modules/review/flows/threads/components/composer/comment-source-selector'
import type { TemplateDefinition } from '@/modules/template/domain/definition-schema'
import type { PersistedResumeSnapshot } from '@/modules/resume/contracts/schema/persisted'
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  getResumeVersionForShare,
  listResumeVersions,
} from '@/modules/resume/adapters/history/queries/versions'
import { mapSourceToPersistedSnapshot } from '@/modules/resume/domain/snapshot'

export interface CommentReviewMode {
  sources: CommentSourceOption[]
  sourcesLoading: boolean
  switching: boolean
  error: string | null
  selectedKey: CommentSourceOption['key']
  access: CommentAccessContext
  snapshotOverride: PersistedResumeSnapshot | null
  definitionOverride: TemplateDefinition | null
  projectionReferenceDate: string | undefined
  sourceLabel: string
  isWorking: boolean
  selectSource: (key: CommentSourceOption['key']) => Promise<boolean>
}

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
}): CommentReviewMode {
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
        versionId: versions?.find((version) => version.status === 'active')?.id,
      },
      ...(collaboratorMode ? [] : (versions ?? []))
        .filter((version) => version.status === 'frozen')
        .map((version) => ({
          key: `history:${version.id}` as const,
          kind: 'history' as const,
          historyVersionId: version.id,
          label: historyLabel(version),
          versionNo: version.version_no,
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

  const [switching, setSwitching] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [selectedKey, setSelectedKey] =
    useState<CommentSourceOption['key']>('working')

  const [snapshotOverride, setSnapshotOverride] =
    useState<PersistedResumeSnapshot | null>(null)

  const [projectionReferenceDate, setProjectionReferenceDate] =
    useState<string>()

  useEffect(() => {
    setSelectedKey('working')
    setSnapshotOverride(null)
    setProjectionReferenceDate(undefined)
    setSwitching(false)
    setError(null)
  }, [collaboratorMode, resumeId, owner])

  const selectSource = useCallback(
    async (key: CommentSourceOption['key']) => {
      if (key === selectedKey) return true
      if (collaboratorMode && key !== 'working') return false

      const source = sources.find((item) => item.key === key)

      if (!source) return false

      setSwitching(true)
      setError(null)

      try {
        if (source.kind === 'working') {
          setSnapshotOverride(null)
          setProjectionReferenceDate(undefined)
        } else {
          const version = await getResumeVersionForShare(
            resumeId ?? '',
            source.historyVersionId,
          )

          setSnapshotOverride(mapSourceToPersistedSnapshot(version.snapshot))
          setProjectionReferenceDate(source.projectionReferenceDate)
        }

        setSelectedKey(key)

        return true
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : '评论来源切换失败')

        return false
      } finally {
        setSwitching(false)
      }
    },
    [collaboratorMode, resumeId, selectedKey, sources],
  )

  useEffect(() => {
    if (
      !active ||
      !versions ||
      sources.some((source) => source.key === selectedKey)
    )
      return

    setSelectedKey('working')
    setSnapshotOverride(null)
    setProjectionReferenceDate(undefined)
    setError('正在审阅的历史版本已删除，已切回当前工作版本')
  }, [active, selectedKey, sources, versions])

  const selected =
    sources.find((source) => source.key === selectedKey) ?? sources[0]!

  const access = useMemo<CommentAccessContext>(() => {
    if (collaboratorMode && collaboratorAccess) return collaboratorAccess
    if (selected.kind === 'history')
      return { kind: 'owner', versionId: selected.historyVersionId }

    return { kind: 'owner', resumeId: resumeId ?? '' }
  }, [collaboratorAccess, collaboratorMode, resumeId, selected])

  return {
    sources,
    sourcesLoading,
    switching,
    error: error ?? listError?.message ?? null,
    selectedKey,
    access,
    snapshotOverride,
    definitionOverride: null,
    projectionReferenceDate,
    sourceLabel: selected.kind === 'working' ? workingLabel : selected.label,
    isWorking: selected.kind === 'working',
    selectSource,
  }
}
