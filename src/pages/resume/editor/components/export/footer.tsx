import type { useExportReadiness } from './use-export-readiness'
import { FileText, Printer } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DialogFooter } from '@/components/ui/dialog'

export function ExportFooter({
  onBack,
  onPdf,
  onWord,
  hasErrors = false,
}: {
  onBack: () => void
  onPdf?: () => void
  onWord?: () => void
  hasErrors?: boolean
}) {
  return (
    <DialogFooter className='grid shrink-0 grid-cols-2 gap-2 border-t pt-4 sm:flex sm:justify-end'>
      <Button
        className='col-span-2 sm:mr-auto'
        variant='ghost'
        onClick={onBack}
      >
        返回编辑
      </Button>
      <Button
        variant={hasErrors ? 'destructive' : 'outline'}
        disabled={!onPdf}
        onClick={onPdf}
      >
        <Printer data-icon='inline-start' />
        导出 PDF
      </Button>
      <Button
        variant={hasErrors ? 'destructive' : 'default'}
        disabled={!onWord}
        onClick={onWord}
      >
        <FileText data-icon='inline-start' />
        导出 Word
      </Button>
    </DialogFooter>
  )
}

export function ExportNotes({
  ready,
  enabled,
}: {
  ready: ReturnType<typeof useExportReadiness>
  enabled: boolean
}) {
  return (
    <>
      {enabled && !ready.pdfReady && (
        <p role='status' className='text-xs text-muted-foreground'>
          {ready.error ?? 'PDF 分页准备中…'}
        </p>
      )}
      {enabled && !ready.wordReady && (
        <p role='status' className='text-xs text-muted-foreground'>
          Word 内容准备中…
        </p>
      )}
      <p className='text-xs text-muted-foreground'>
        Word 可能替换设备中缺失的字体。
      </p>
    </>
  )
}
