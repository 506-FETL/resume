import { z } from 'zod'
import { createExperienceSchema, durationField } from '../shared'

export const workExperienceFormSchema = createExperienceSchema({
  companyName: z.string().trim(),
  position: z.string().trim(),
  workDuration: durationField,
  workInfo: z.string().trim(),
})

export type WorkExperienceFormType = z.infer<typeof workExperienceFormSchema>

export type WorkExperienceItem = WorkExperienceFormType['items'][number]

export const DEFAULT_WORK_EXPERIENCE: WorkExperienceFormType = {
  items: [
    {
      entryId: 'default_work_experience_1',
      hidden: false,
      companyName: '',
      position: '',
      workDuration: ['', ''],
      workInfo: '',
    },
  ],
}
