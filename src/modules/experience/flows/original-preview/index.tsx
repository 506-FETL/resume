import { prepareOriginalViewer } from './prepare'
import { useEffect, useState } from 'react'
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
import { useExperienceSourcesStore } from '@/modules/experience/flows/sources'
import { experienceError } from '../library/utils'
import { experiencePreviewKind } from '../../../../../supabase/functions/shared/experience-file-formats'

export default function ExperienceOriginalPreview({
  sourceId,
  version,
  preparedOriginal,
}: {
  sourceId: string
  preparedOriginal?: Promise<Blob>
  version: ExperienceSourceVersion
}) {
  const generation = useExperienceSourcesStore((state) => state.generation)
  const [blob, setBlob] = useState<Blob | null>(null)
  const [text, setText] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const kind = experiencePreviewKind(version.fileName ?? '')
  const isText = kind === 'text'

  useEffect(() => {
    if (!kind) return

    let active = true

    prepareOriginalViewer(kind)?.catch(() => {})

    setBlob(null)
    setText(null)
    setError(null)

    const request =
      !attempt && preparedOriginal
        ? preparedOriginal
        : useExperienceSourcesStore.getState().original(sourceId, version.id)

    request
      .then(async (next) => {
        const originalText = isText ? await next.text() : null

        if (!active) return

        setBlob(next)
        setText(originalText)
      })
      .catch((cause) => {
        if (active) setError(experienceError(cause))
      })

    return () => {
      active = false
    }
  }, [
    sourceId,
    version.id,
    generation,
    kind,
    isText,
    attempt,
    preparedOriginal,
  ])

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
          <Button
            variant='outline'
            onClick={() => setAttempt((value) => value + 1)}
          >
            重新读取原件
          </Button>
        </div>
      ) : !blob ? (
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
