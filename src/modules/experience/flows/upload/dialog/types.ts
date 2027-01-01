import type { ExperienceSourceReference } from '@/modules/experience/contracts/types'
import type { UploadTab } from '../queue'

export interface ExperienceUploadDialogProps {
  returnFocusTo?: HTMLElement | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onComplete?: (references: ExperienceSourceReference[]) => void
  initialTab?: UploadTab
  sourceId?: string
  sourceName?: string
  currentVersionId?: string | null
}
