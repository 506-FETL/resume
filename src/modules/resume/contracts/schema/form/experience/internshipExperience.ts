import { z } from 'zod'
import { createExperienceSchema, durationField } from '../shared'

export const internshipExperienceFormSchema = createExperienceSchema({
  companyName: z.string().trim(),
  position: z.string().trim(),
  internshipDuration: durationField,
  internshipInfo: z.string().trim(),
})

export type InternshipExperienceFormType = z.infer<
  typeof internshipExperienceFormSchema
>

export const DEFAULT_INTERNSHIP_EXPERIENCE: InternshipExperienceFormType = {
  items: [
    {
      entryId: 'default_internship_experience_1',
      hidden: false,
      companyName: '',
      position: '',
      internshipDuration: ['', ''],
      internshipInfo: '',
    },
  ],
}
