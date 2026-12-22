import type {
  ORDERType,
  ResumeSchema,
  ResumeTemplateBinding,
  ResumeType,
  VisibilityFormType,
} from '@/modules/resume/contracts/snapshot'

type VisibleSection = Exclude<ORDERType, 'basics'>

export interface TemplateResumeDataInput extends ResumeSchema {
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
