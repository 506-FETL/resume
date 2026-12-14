import type { ComponentProps } from 'react'
import { createDeferredComponent } from '@/components/deferred-content'

export const CustomEditor = createDeferredComponent<
  ComponentProps<typeof import('./index').default>
>(() => import('./index'), '自定义建议')

export const ValueEditor = createDeferredComponent<
  ComponentProps<typeof import('./card').ValueEditor>
>(
  () => import('./card').then(({ ValueEditor }) => ({ default: ValueEditor })),
  '字段编辑器',
)
