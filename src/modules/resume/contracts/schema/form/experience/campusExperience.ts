import { z } from 'zod'
import { createExperienceSchema, durationField } from '../shared'

export const campusExperienceFormSchema = createExperienceSchema({
  experienceName: z.string().trim().default(''),
  role: z.string().trim().default(''),
  duration: durationField.default(['', '']),
  campusInfo: z.string().trim().default(''),
})

export type CampusExperienceFormType = z.infer<
  typeof campusExperienceFormSchema
>

export const DEFAULT_CAMPUS_EXPERIENCE: CampusExperienceFormType = {
  items: [
    {
      entryId: 'default_campus_experience_1',
      hidden: false,
      experienceName: '',
      role: '',
      duration: ['', ''],
      campusInfo: '',
    },
  ],
}
