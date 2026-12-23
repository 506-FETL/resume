import { z } from 'zod'
import type { ORDERType } from '../fields'
import type { ResumeAppearanceConfig } from './config/appearance'
import type { ResumeSchema } from './form'
import { RESUME_TYPES, type ResumeType } from './resume-type'
import type { ResumeTemplateBinding } from './template-binding'
import type { VisibilityFormType } from './visibility'

export const resumeTypeEnum = z.enum(RESUME_TYPES)

export interface PersistedResumeSnapshot
  extends ResumeSchema, ResumeAppearanceConfig {
  order: ORDERType[]
  visibility: VisibilityFormType
  type: ResumeType
  templateBinding: ResumeTemplateBinding
}

export type ResumeFormPayload = Omit<
  PersistedResumeSnapshot,
  keyof ResumeAppearanceConfig
>

// 编辑时可暂缺模板引用，提交表单时必须补齐。
export type PersistableResumeState = Omit<
  ResumeFormPayload,
  'templateBinding'
> & {
  templateBinding?: ResumeTemplateBinding
}
