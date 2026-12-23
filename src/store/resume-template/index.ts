import { resumeTemplateSource } from '@/composition/template/catalog'
import { createTemplateResourceStore } from './store'

export { createTemplateResourceStore }

export type { ResourceState, TemplateResources } from './types'

export const IDLE_RESOURCE = { status: 'idle' } as const

export const useResumeTemplateStore =
  createTemplateResourceStore(resumeTemplateSource)
