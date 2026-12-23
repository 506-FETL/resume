/* eslint-disable react-refresh/only-export-components */
import type { PropsWithChildren } from 'react'
import type {
  TemplateResumeData,
  TemplateResumeDataInput,
} from '../../../contracts/resume-data'

export type {
  TemplateResumeData,
  TemplateResumeDataInput,
} from '../../../contracts/resume-data'

import { createContext, use } from 'react'
import { normalizeResumeFormData } from '@/modules/resume/contracts/schema/normalize'

const TemplateResumeDataContext = createContext<TemplateResumeData | null>(null)

export function buildTemplateResumeData(
  snapshot: TemplateResumeDataInput,
): TemplateResumeData {
  const formData = normalizeResumeFormData(snapshot)

  return {
    type: snapshot.type,
    order: snapshot.order,
    visibility: snapshot.visibility,
    ...formData,
    templateBinding: snapshot.templateBinding,
    // visibility 存的是“是否隐藏”，runtime 读取时需要转换成“是否显示”
    getVisibility: (id) => snapshot.visibility[id] !== true,
  }
}

export function TemplateResumeDataProvider({
  children,
  value,
}: PropsWithChildren<{ value: TemplateResumeData }>) {
  return (
    <TemplateResumeDataContext value={value}>
      {children}
    </TemplateResumeDataContext>
  )
}

export function useTemplateResumeData(): TemplateResumeData {
  const context = use(TemplateResumeDataContext)

  if (!context) {
    throw new Error(
      'useTemplateResumeData must be used within a TemplateResumeDataProvider',
    )
  }

  return context
}
