import type { ExperienceSourceKind } from '@/lib/experience-sources/types'
import { needsPagePreview } from '@/features/experience-sources/original-preview/prepare'
import FileCitationView from '@/features/experience-sources/file-citation-view'
import { useState } from 'react'
import { FileText, FileType } from 'lucide-react'
import { SourceHeading } from './source-heading'
import { Button } from '@/components/ui/button'
import { OriginalPreviewPlaceholder } from '@/features/experience-sources/original-preview/placeholder'
import { ExperienceSourceReader } from '@/features/experience-sources/source-reader'
import ExperienceOriginalPreview from '@/features/experience-sources/original-preview'
import type {
  ExperienceSource,
  ExperienceSourceReadResult,
} from '@/lib/experience-sources/types'
import { SourceActions } from './source-actions'

export default function SourceDetailContent({
  actionDetail,
  sourceId,
  blockId,
  page,
  sheet,
  source,
  detail,
  onLoaded,
  preparedOriginal,
  previewKind,
}: {
  actionDetail: ExperienceSourceReadResult | null
  sourceId: string
  blockId?: string
  page?: number
  sheet?: string
  source?: ExperienceSource
  detail: ExperienceSourceReadResult | null
  onLoaded: (next: ExperienceSourceReadResult) => void
  preparedOriginal?: Promise<Blob>
  previewKind?: ExperienceSourceKind | null
}) {
  const [alternateVersion, setAlternateVersion] = useState<string>()
  const switched = !!detail && alternateVersion === detail.version.id
  const showExtracted = blockId ? !switched : switched

  const toggleLabel = showExtracted
    ? '查看原件'
    : blockId
      ? '查看引用'
      : '提取文字'

  const showFileView =
    !!detail?.version.fileName &&
    (page ||
      sheet ||
      needsPagePreview(detail.version.fileName, detail.version.fileMime))

  return (
    <>
      <header className='relative flex min-h-11 shrink-0 items-center gap-1 pl-10 sm:gap-3 sm:pl-12'>
        <SourceHeading source={source} version={detail?.version} />
        {detail?.version.fileName &&
          (detail.version.blockCount > 0 || blockId) && (
            <Button
              title={toggleLabel}
              className='@max-[720px]/workspace:size-9'
              variant='outline'
              size='sm'
              aria-pressed={showExtracted}
              onClick={() =>
                setAlternateVersion(switched ? undefined : detail.version.id)
              }
            >
              {showExtracted ? <FileType /> : <FileText />}
              <span className='@max-[720px]/workspace:sr-only'>
                {toggleLabel}
              </span>
            </Button>
          )}
        {actionDetail && (
          <SourceActions
            sourceId={sourceId}
            source={source ?? actionDetail.source}
            detail={actionDetail}
            versionReady={Boolean(detail)}
            reference={{
              sourceId,
              versionId: actionDetail.version.id,
              name: source?.name ?? actionDetail.source.name,
            }}
            onRenamed={(updatedSource) =>
              onLoaded({ ...actionDetail, source: updatedSource })
            }
          />
        )}
      </header>
      <div
        key={detail?.version.id}
        className='[&_[data-continuous-reader]]:h-full min-h-0 min-w-0 flex-1 overflow-auto overscroll-contain rounded-xl border bg-muted/40'
      >
        {!detail && <OriginalPreviewPlaceholder kind={previewKind} />}
        {detail && !showExtracted && showFileView && (
          <FileCitationView
            key={JSON.stringify([sourceId, detail.version.id, page, sheet])}
            sourceId={sourceId}
            versionId={detail.version.id}
            page={page}
            sheet={sheet}
          />
        )}
        {detail?.version.fileName && !showExtracted && !showFileView && (
          <ExperienceOriginalPreview
            key={detail.version.id}
            sourceId={sourceId}
            version={detail.version}
            preparedOriginal={preparedOriginal}
          />
        )}
        {detail && (!detail.version.fileName || showExtracted) && (
          <div className='mx-auto min-h-full max-w-3xl bg-background px-5 py-6 sm:px-12 sm:py-9'>
            <ExperienceSourceReader
              continuous
              sourceId={sourceId}
              versionId={detail.version.id}
              blockId={blockId}
              onLoaded={onLoaded}
            />
          </div>
        )}
      </div>
    </>
  )
}
