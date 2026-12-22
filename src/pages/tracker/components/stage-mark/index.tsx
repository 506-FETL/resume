import {
  Bookmark,
  CheckCheck,
  ClipboardCheck,
  MessagesSquare,
  PencilLine,
  ScanSearch,
  Send,
  Archive,
} from 'lucide-react'
import type { ApplicationStatus } from '@/modules/tracker/contracts/jobs'

const marks = {
  saved: Bookmark,
  applied: Send,
  assessment: ClipboardCheck,
  screen: ScanSearch,
  written: PencilLine,
  interview: MessagesSquare,
  offer: CheckCheck,
  rejected: Archive,
}

export function StageMark({ status }: { status: ApplicationStatus }) {
  const Icon = marks[status]

  return <Icon aria-hidden strokeWidth={1.8} className='size-4 shrink-0' />
}
