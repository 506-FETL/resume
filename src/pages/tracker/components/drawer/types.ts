import type { ORDERType } from '@/modules/resume/contracts/fields'
import type { PersistedResumeSnapshot } from '@/modules/resume/contracts/schema/persisted'
import type { ResumeSchema } from '@/modules/resume/contracts/schema/form'
import type { ResumeTemplateBinding } from '@/modules/resume/contracts/schema/template-binding'
import type { ResumeType } from '@/modules/resume/contracts/schema/resume-type'
import type { VisibilityFormType } from '@/modules/resume/contracts/schema/visibility'

export type ResumePreviewData = Partial<ResumeSchema> &
  Pick<Partial<PersistedResumeSnapshot>, 'spacing' | 'font' | 'theme'> & {
    display_name?: string
    updated_at?: string | null
    type?: ResumeType
    template_binding?: ResumeTemplateBinding
    order?: ORDERType[]
    visibility?: Partial<VisibilityFormType> | Record<string, boolean>
  }
