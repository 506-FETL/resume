import {
  Bookmark,
  CircleCheck,
  CircleStop,
  ClipboardCheck,
  MessagesSquare,
  NotebookPen,
  ScanSearch,
  Send,
} from 'lucide-react'

export const STAGE_ICON = {
  saved: Bookmark,
  applied: Send,
  assessment: ClipboardCheck,
  screen: ScanSearch,
  written: NotebookPen,
  interview: MessagesSquare,
  offer: CircleCheck,
  rejected: CircleStop,
}

export const STAGE_TITLE = {
  saved: '保存职位',
  applied: '投递简历',
  assessment: '在线测评',
  screen: '简历筛选',
  written: '笔试',
  interview: '面试',
  offer: '已录用',
  rejected: '已结束',
}
