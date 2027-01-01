import type { getTemplateProjection } from '../template-projection'
import type { TemplateStyleEnvironment } from '@/modules/template/domain/declarative/styles/styles'
import { createContext, use } from 'react'

type ResumeContextValue = ReturnType<typeof getTemplateProjection> & {
  environment: TemplateStyleEnvironment
}

export const ResumeContext = createContext<ResumeContextValue | null>(null)

export function useResumeContext() {
  const context = use(ResumeContext)

  if (!context)
    throw new Error('useResumeContext 必须在 TemplateRuntimeProviders 内部使用')

  return context
}
