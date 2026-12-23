import type { ORDERType } from '@/modules/resume/contracts/fields'
import type { ResumeSchema } from '@/modules/resume/contracts/schema/form'
import type { ResumeTemplateBinding } from '@/modules/resume/contracts/schema/template-binding'
import type { ResumeType } from '@/modules/resume/contracts/schema/resume-type'
import type { VisibilityFormType } from '@/modules/resume/contracts/schema/visibility'

type VisibleSection = Exclude<ORDERType, 'basics'>

export interface TemplateResumeDataInput extends Partial<ResumeSchema> {
  order: ORDERType[]
  type: ResumeType
  visibility: VisibilityFormType
  templateBinding?: ResumeTemplateBinding
}

export interface TemplateResumeData extends ResumeSchema {
  order: ORDERType[]
  type: ResumeType
  visibility: VisibilityFormType
  templateBinding?: ResumeTemplateBinding
  getVisibility: (id: VisibleSection) => boolean
}
