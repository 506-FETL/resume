import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { createDeferredComponent } from '@/components/deferred-content'
import { Button } from '@/components/ui/button'
import { SourceDetailSkeleton } from '@/modules/experience/flows/original-preview/placeholder'
import { prepareOriginalViewer } from '@/modules/experience/flows/original-preview/prepare'
import { experienceError } from '@/modules/experience/flows/library/utils'
import type {
  ExperienceSource,
  ExperienceSourceReadResult,
} from '@/modules/experience/contracts/types'
import { useExperienceSourcesStore } from '@/modules/experience/flows/sources'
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
  const [readAttempt, setReadAttempt] = useState(0)
  const [readError, setReadError] = useState<string | null>(null)
  const [detail, setDetail] = useState<ExperienceSourceReadResult | null>(null)
  const [readVersion, setReadVersion] = useState<string>()
  const [original, setOriginal] = useState<Promise<Blob>>()
  const targetVersion = versionId ?? listSource?.currentVersionId ?? undefined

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

  useEffect(() => {
    let active = true
    let prepared: Promise<Blob> | undefined
    const store = useExperienceSourcesStore.getState()
    const metadata = store.read(sourceId, targetVersion, 0, readAttempt > 0)

    setReadError(null)
    setOriginal(undefined)

    function preparePreview(version: string, kind: string) {
      prepareOriginalViewer(kind)?.catch(() => {})

      prepared = store.original(sourceId, version)
      // 保留这一次读取的结果，由原件区域展示错误并提供重试。
      prepared.catch(() => {})
    }

    if (
      targetVersion &&
      sourceKind &&
      !targetedView &&
      sourceKind !== 'file' &&
      sourceKind !== 'paste'
    )
      preparePreview(targetVersion, sourceKind)

    metadata
      .then((next) => {
        if (!active) return

        const kind =
          next.version.fileName && experiencePreviewKind(next.version.fileName)

        if (kind && !prepared && !targetedView)
          preparePreview(next.version.id, kind)

        setOriginal(prepared)
        setReadVersion(targetVersion)
        setDetail(next)
      })
      .catch((cause) => {
        if (active) setReadError(experienceError(cause))
      })

    return () => {
      active = false
    }
  }, [sourceId, targetVersion, sourceKind, readAttempt, targetedView])

  const versionMatches = targetVersion
    ? targetVersion === detail?.version.id
    : readVersion === undefined

  const current = versionMatches ? detail : null

  const source = listSource ?? current?.source

  return (
    <>
      {readError ? (
        <div role='alert' className='space-y-2 overflow-auto p-1 pl-12 text-sm'>
          <h1 className='min-h-10 break-words text-lg font-semibold'>
            {source?.name ?? '资料原文'}
          </h1>
          <p className='text-destructive'>{readError}</p>
          <Button
            variant='outline'
            onClick={() => setReadAttempt((value) => value + 1)}
          >
            重新读取
          </Button>
        </div>
      ) : (
        <SourceDetailContent
          actionDetail={detail}
          sourceId={sourceId}
          previewKind={
            blockId
              ? 'text'
              : sheet
                ? 'spreadsheet'
                : page
                  ? 'pdf'
                  : current?.version.fileName
                    ? experiencePreviewKind(current.version.fileName)
                    : sourceKind
          }
          blockId={blockId}
          page={page}
          sheet={sheet}
          source={source}
          detail={current}
          onLoaded={setDetail}
          onRenamed={(updatedSource) =>
            setDetail((current) =>
              current?.source.id === updatedSource.id
                ? { ...current, source: updatedSource }
                : current,
            )
          }
          preparedOriginal={original}
        />
      )}
    </>
  )
}
