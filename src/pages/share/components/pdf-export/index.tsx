import { backgroundFailure } from '@/lib/diagnostics'
import type { RefObject } from 'react'
import type { ResumeDocumentState } from '@/modules/template/ui/pagination/types'
import { FileDown } from 'lucide-react'
import { useResumePrint } from '@/modules/template/ui/pagination/use-resume-print'
import { Button } from '@/components/ui/button'

interface PdfExportProps {
  contentRef: RefObject<HTMLDivElement | null>
  documentState: ResumeDocumentState
  documentTitle: string
}

export default function PdfExport({
  contentRef,
  documentState,
  documentTitle,
}: PdfExportProps) {
  const handlePrint = useResumePrint({
    contentRef,
    documentState,
    documentTitle: documentTitle ? `${documentTitle}-简历` : '简历',
  })

  return (
    <Button
      variant='outline'
      disabled={documentState.status !== 'ready'}
      onClick={() => handlePrint().catch(backgroundFailure.render)}
    >
      <FileDown data-icon='inline-start' />
      {documentState.status === 'measuring'
        ? '准备中…'
        : documentState.status === 'error'
          ? '分页失败'
          : '下载 PDF'}
    </Button>
  )
}
