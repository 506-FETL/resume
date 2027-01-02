import { useSearchParams } from 'react-router-dom'
import useCurrentResumeStore from '@/modules/resume/store/current'
import { loadComponent } from '@/lib/loading/load-component'
import { createDeferredComponent } from '@/components/deferred-content'
import { EditorToolbarSkeleton } from '@/app/page-skeletons/editor-toolbar'

const Toolbar = createDeferredComponent(
  loadComponent(
    () => import('@/pages/resume/editor/components/toolbar'),
    'ResumeConfigToolbar',
  ),
  '简历工具栏',
  <EditorToolbarSkeleton />,
  { wrapFallback: false, errorClassName: 'min-h-9 flex-row gap-2 p-0' },
)

export function ResumeConfigToolbar() {
  const [params] = useSearchParams()
  const currentId = useCurrentResumeStore((state) => state.resumeId)
  const resumeId = params.get('resumeId') ?? currentId

  return resumeId ? <Toolbar /> : null
}
