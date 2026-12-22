import type {
  ExperienceSourceReference,
  ExtractedExperienceFile,
} from '@/modules/experience/contracts/types'

export type UploadTab = 'files' | 'paste'

export type UploadJob = {
  tab: UploadTab
  operationId: string
  sourceId?: string
  name: string
  archiveName?: string
  file?: File
  text?: string
  extracted?: ExtractedExperienceFile
  status:
    | 'queued'
    | 'reading'
    | 'saving'
    | 'ready'
    | 'failed'
    | 'unknown'
    | 'cancelled'
  error?: string
  controller: AbortController
}

export interface ExperienceUploadDialogProps {
  returnFocusTo?: HTMLElement | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onComplete?: (references: ExperienceSourceReference[]) => void
  initialTab?: UploadTab
  sourceId?: string
  sourceName?: string
}
