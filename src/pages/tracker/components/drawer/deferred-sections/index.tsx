import { createDeferredComponent } from '@/components/deferred-content'
import { loadComponent } from '@/lib/loading/load-component'
import { EditPlaceholder } from '../edit-placeholder'
import type { ComponentProps } from 'react'

export const DrawerStageDetail = createDeferredComponent<
  ComponentProps<typeof import('../stage-detail').default>
>(() => import('../stage-detail'), '阶段详情')

export const DrawerEditForm = createDeferredComponent<
  ComponentProps<typeof import('../edit-form').default>
>(
  loadComponent(() => import('../edit-form'), 'default'),
  '职位编辑表单',
  (props) => <EditPlaceholder {...props} />,
  { wrapFallback: false },
)
