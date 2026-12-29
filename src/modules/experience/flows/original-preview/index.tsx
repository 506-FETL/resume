import { backgroundFailure } from '@/lib/diagnostics'
import { prepareOriginalViewer } from './prepare'
import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { originalQuery } from '@/modules/experience/store/reads'
import {
  PdfPreview,
  DocxPreview,
  SpreadsheetPreview,
  ImagePreview,
} from './viewers'
import { FileText } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { OriginalPreviewPlaceholder } from './placeholder'
import type { ExperienceSourceVersion } from '@/modules/experience/contracts/types'
import { useExperienceSourcesStore } from '@/modules/experience/store'
import { experienceError } from '../library/utils'
import { experiencePreviewKind } from '../../../../../supabase/functions/shared/experience-file-formats'

export default function ExperienceOriginalPreview({
  sourceId,
  version,
}: {
  sourceId: string
  version: ExperienceSourceVersion
}) {
  const owner = useExperienceSourcesStore((state) => state.ownerId)
  const kind = experiencePreviewKind(version.fileName ?? '')

  const {
    data: blob,
    error: readError,
    refetch,
  } = useQuery({
    ...originalQuery(owner, sourceId, version.id),
    enabled: !!owner && !!kind,
  })

  const [decoded, setDecoded] = useState<{
    file: Blob
    text?: string
    error?: string
  }>()

  const text = decoded?.file === blob ? decoded?.text : undefined

  const error = readError
    ? experienceError(readError)
    : decoded?.file === blob
      ? decoded?.error
      : undefined

  useEffect(() => {
    if (kind) prepareOriginalViewer(kind)?.catch(backgroundFailure.script)
  }, [kind])

  useEffect(() => {
    if (!blob || kind !== 'text') return

    let active = true

    blob
      .text()
      .then((text) => {
        if (active) setDecoded({ file: blob, text })
      })
      .catch((cause) => {
        if (active) setDecoded({ file: blob, error: experienceError(cause) })
      })

    return () => {
      active = false
    }
  }, [blob, kind])

  if (!kind)
    return (
      <div className='mx-auto flex min-h-full max-w-lg flex-col items-center justify-center gap-3 p-6 text-center'>
        <FileText className='size-6 text-muted-foreground' aria-hidden />
        <p className='break-words text-sm font-medium'>{version.fileName}</p>
        <p className='text-xs text-muted-foreground'>
          原件已保存
          {version.fileSize !== null
            ? ` · ${(version.fileSize / 1024).toFixed(1)} KB`
            : ''}
          。此格式暂不支持在线预览，请下载查看。
        </p>
      </div>
    )

  return (
    <div
      className={
        kind === 'pdf' || kind === 'docx' || kind === 'spreadsheet'
          ? 'h-full'
          : 'p-3 sm:p-5'
      }
    >
      {error ? (
        <div
          role='alert'
          className='flex min-h-48 flex-col items-center justify-center gap-3 p-5 text-center text-sm'
        >
          <p className='text-destructive'>{error}</p>
          <Button variant='outline' onClick={() => refetch()}>
            重新读取原件
          </Button>
        </div>
      ) : !blob || (kind === 'text' && text === undefined) ? (
        <OriginalPreviewPlaceholder kind={kind} />
      ) : kind === 'pdf' ? (
        <PdfPreview blob={blob} />
      ) : kind === 'docx' ? (
        <DocxPreview blob={blob} name={version.fileName!} />
      ) : kind === 'spreadsheet' ? (
        <SpreadsheetPreview blob={blob} name={version.fileName!} />
      ) : kind === 'image' ? (
        <ImagePreview blob={blob} name={version.fileName!} />
      ) : (
        <pre className='mx-auto max-w-3xl rounded-md bg-background p-5 font-sans text-[15px] leading-7 wrap-anywhere whitespace-pre-wrap shadow-sm sm:p-10'>
          {text}
        </pre>
      )}
    </div>
  )
}
