import { backgroundFailure } from '@/lib/diagnostics'
import { useEffect } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  originalQuery,
  sourceReadQuery,
} from '@/modules/experience/store/reads'
import { useLocation } from 'react-router-dom'
import { createDeferredComponent } from '@/components/deferred-content'
import { Button } from '@/components/ui/button'
import { SourceDetailSkeleton } from '@/modules/experience/flows/original-preview/placeholder'
import { prepareOriginalViewer } from '@/modules/experience/flows/original-preview/prepare'
import { experienceError } from '@/modules/experience/flows/library/utils'
import type { ExperienceSource } from '@/modules/experience/contracts/types'
import { useExperienceSourcesStore } from '@/modules/experience/store'
import { experiencePreviewKind } from '../../../../../supabase/functions/shared/experience-file-formats'

const SourceDetailContent = createDeferredComponent(
  () => import('./content'),
  '资料详情',
  ({ previewKind }) => <SourceDetailSkeleton kind={previewKind} />,
)

export default function SourceDetail({
  sourceId,
  versionId,
  blockId,
  listSource,
}: {
  sourceId: string
  versionId?: string
  blockId?: string
  listSource?: ExperienceSource
}) {
  const owner = useExperienceSourcesStore((state) => state.ownerId)
  const client = useQueryClient()
  const targetVersion = versionId ?? listSource?.currentVersionId ?? undefined

  const result = useQuery({
    ...sourceReadQuery(owner, sourceId, targetVersion),
    // 上传新版本时保持同一份资料的操作菜单挂载，正文只显示目标版本。
    placeholderData: (previous, query) =>
      query?.queryKey[1] === owner && previous?.source.id === sourceId
        ? previous
        : undefined,
  })

  const current = result.isPlaceholderData ? null : (result.data ?? null)
  const source = current?.source ?? listSource

  const query = new URLSearchParams(useLocation().search)

  const sameVersion =
    query.get('sourceId') === sourceId &&
    query.get('versionId') === targetVersion

  const number = sameVersion ? Number(query.get('page')) : 0
  const page = Number.isSafeInteger(number) && number > 0 ? number : undefined
  const sheet = sameVersion ? query.get('sheet') || undefined : undefined
  const targetedView = !blockId && !!(page || sheet)

  const sourceKind =
    targetVersion === listSource?.currentVersionId
      ? listSource?.kind
      : undefined

  const previewVersion = current?.version.id ?? targetVersion

  const previewKind = current?.version.fileName
    ? experiencePreviewKind(current.version.fileName)
    : sourceKind

  useEffect(() => {
    if (
      !owner ||
      !previewVersion ||
      !previewKind ||
      targetedView ||
      previewKind === 'file' ||
      previewKind === 'paste'
    )
      return

    prepareOriginalViewer(previewKind)?.catch(backgroundFailure.script)
    client.prefetchQuery(originalQuery(owner, sourceId, previewVersion))
  }, [owner, sourceId, previewVersion, previewKind, targetedView, client])

  return (
    <>
      {result.isError && !current ? (
        <div role='alert' className='space-y-2 overflow-auto p-1 pl-12 text-sm'>
          <h1 className='min-h-10 break-words text-lg font-semibold'>
            {source?.name ?? '资料原文'}
          </h1>
          <p className='text-destructive'>{experienceError(result.error)}</p>
          <Button variant='outline' onClick={() => result.refetch()}>
            重新读取
          </Button>
        </div>
      ) : (
        <SourceDetailContent
          actionDetail={result.data ?? null}
          sourceId={sourceId}
          previewKind={
            blockId
              ? 'text'
              : sheet
                ? 'spreadsheet'
                : page
                  ? 'pdf'
                  : previewKind
          }
          blockId={blockId}
          page={page}
          sheet={sheet}
          source={source}
          detail={current}
        />
      )}
    </>
  )
}
