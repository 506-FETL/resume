import { Files, FolderKanban, LayoutTemplate, PencilRuler } from 'lucide-react'

export const SHORTCUTS = [
  { title: '职业档案', to: '/experience', icon: Files },
  { title: '求职看板', to: '/tracker', icon: FolderKanban },
  { title: '简历模板', to: '/template', icon: LayoutTemplate },
  { title: '简历优化', to: '/optimize', icon: PencilRuler },
] as const
