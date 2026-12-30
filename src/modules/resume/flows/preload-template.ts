import type { ResumeTemplateBinding } from '@/modules/resume/contracts/schema/template-binding'
import { workspaceQueryClient } from '@/lib/data/query-client'
import { definitionQuery } from '@/modules/template/store'

export function preloadTemplate(binding?: ResumeTemplateBinding) {
  if (binding) workspaceQueryClient.prefetchQuery(definitionQuery(binding))
}
