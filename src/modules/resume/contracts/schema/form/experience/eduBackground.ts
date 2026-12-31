import { z } from 'zod'
import { createExperienceSchema, durationField } from '../shared'

const degree = z.enum([
  '不填',
  '初中',
  '高中',
  '中专',
  '大专',
  '本科',
  '学士',
  '硕士',
  '博士',
  'MBA',
  'EMBA',
  '其他',
])

export type Degree = z.infer<typeof degree>

export const eduBackgroundFormSchema = createExperienceSchema({
  schoolName: z.string().trim().default(''),
  professional: z.string().trim().default(''),
  degree,
  duration: durationField,
  eduInfo: z.string().trim(),
})

export type EduBackgroundFormType = z.infer<typeof eduBackgroundFormSchema>

export const DEFAULT_EDU_BACKGROUND: EduBackgroundFormType = {
  items: [
    {
      entryId: 'default_edu_background_1',
      schoolName: '',
      professional: '',
      degree: '不填',
      duration: ['', ''],
      eduInfo: '',
    },
  ],
}
