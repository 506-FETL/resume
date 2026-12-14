import type { useExportReadiness } from './use-export-readiness'
import { FileText, Printer } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DialogFooter } from '@/components/ui/dialog'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'

export type ExportFormat = 'pdf' | 'word'

export function ExportFooter({
  format,
  onBack,
  onExport,
}: {
  format: ExportFormat
  onBack: () => void
  onExport?: () => void
}) {
  return (
    <DialogFooter className='flex-row shrink-0 justify-between gap-2 border-t pt-4 sm:justify-between'>
      <Button variant='ghost' onClick={onBack}>
        返回编辑
      </Button>
      <Button disabled={!onExport} onClick={onExport}>
        {format === 'pdf' ? <Printer /> : <FileText />}
        {format === 'pdf' ? '导出 PDF' : '导出 Word'}
      </Button>
    </DialogFooter>
  )
}

export function ExportOptions({
  name,
  format,
  onChange,
  disabled,
}: {
  name: string
  format: ExportFormat
  onChange: (format: ExportFormat) => void
  disabled: boolean
}) {
  return (
    <Tabs
      className='shrink-0 gap-2'
      value={format}
      onValueChange={(value) => onChange(value as ExportFormat)}
    >
      <TabsList aria-label='导出格式' className='w-full'>
        <TabsTrigger value='pdf' disabled={disabled}>
          PDF
        </TabsTrigger>
        <TabsTrigger value='word' disabled={disabled}>
          Word
        </TabsTrigger>
      </TabsList>
      {(['pdf', 'word'] as const).map((value) => (
        <TabsContent key={value} value={value}>
          <p className='flex min-w-0 items-center gap-1.5 font-medium'>
            <FileText
              aria-hidden
              className='size-4 shrink-0 text-muted-foreground'
            />
            <span className='truncate'>
              {name ? `${name}-简历` : '我的简历'}
            </span>
            <span className='-ml-1.5 shrink-0'>
              {value === 'pdf' ? '.pdf' : '.doc'}
            </span>
          </p>
          <p className='mt-1 text-xs text-muted-foreground'>
            {value === 'pdf'
              ? '在打印窗口选择“另存为 PDF”。'
              : 'Word 可能替换设备中缺失的字体。'}
          </p>
        </TabsContent>
      ))}
    </Tabs>
  )
}

export function ExportNotes({
  ready,
  format,
}: {
  ready: ReturnType<typeof useExportReadiness>
  format: ExportFormat
}) {
  if (format === 'pdf' ? ready.pdfReady : ready.wordReady) return null

  return (
    <p role='status' className='text-xs text-muted-foreground'>
      {ready.error ??
        (format === 'pdf' ? 'PDF 分页准备中…' : 'Word 内容准备中…')}
    </p>
  )
}
