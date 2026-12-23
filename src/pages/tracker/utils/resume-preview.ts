import type { ResumePreviewData } from '../components/drawer/types'
import type { TemplateResumeDataInput } from '@/modules/template/ui/runtime/context/resume-data-context'
import { DEFAULT_ORDER } from '@/modules/resume/contracts/fields'
import { DEFAULT_VISIBILITY } from '@/modules/resume/contracts/schema/visibility'
import {
  migrateOrder,
  migrateVisibility,
} from '@/modules/resume/contracts/schema/legacy-fields'
import { normalizeResumeType } from '@/modules/resume/contracts/schema/resume-type'
import { resolveResumeTemplateBinding } from '@/modules/resume/contracts/schema/template-binding'

export function normalizeResumePreviewData(
  data: ResumePreviewData,
): TemplateResumeDataInput {
  const type = normalizeResumeType(data.type)

  return {
    ...data,
    order: migrateOrder(data.order ?? DEFAULT_ORDER),
    visibility: migrateVisibility(data.visibility ?? DEFAULT_VISIBILITY),
    type,
    templateBinding: resolveResumeTemplateBinding(data.template_binding),
  }
}
