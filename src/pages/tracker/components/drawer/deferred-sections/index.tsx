import { createDeferredComponent } from '@/components/deferred-content'
import { FormSkeleton } from '@/components/loading-skeleton'
import type { ComponentProps } from 'react'

export const DrawerStageDetail = createDeferredComponent<
  ComponentProps<typeof import('../stage-detail').default>
>(() => import('../stage-detail'), '阶段详情')

export const DrawerEditForm = createDeferredComponent<
  ComponentProps<typeof import('../edit-form').default>
>(
  () => import('../edit-form'),
  '职位编辑表单',
  <FormSkeleton label='正在加载职位编辑表单' className='px-0' />,
  { wrapFallback: false },
)
