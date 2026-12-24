import { loadComponent } from '@/lib/loading/load-component'
import { createDeferredComponent } from '@/components/deferred-content'
import { EditorToolbarSkeleton } from '@/app/page-skeletons/editor-toolbar'

export const ResumeConfigToolbar = createDeferredComponent(
  loadComponent(
    () => import('@/pages/resume/editor/components/toolbar'),
    'ResumeConfigToolbar',
  ),
  '简历工具栏',
  <EditorToolbarSkeleton />,
  { wrapFallback: false, errorClassName: 'min-h-9 flex-row gap-2 p-0' },
)
