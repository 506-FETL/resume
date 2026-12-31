import { z } from 'zod'
import { createExperienceSchema, durationField } from '../shared'

export const projectExperienceFormSchema = createExperienceSchema({
  projectName: z.string().trim(),
  participantRole: z.string().trim(),
  projectDuration: durationField,
  projectInfo: z.string().trim(),
})

export type ProjectExperienceFormType = z.infer<
  typeof projectExperienceFormSchema
>

export type ProjectExperienceItem = ProjectExperienceFormType['items'][number]

export const DEFAULT_PROJECT_EXPERIENCE: ProjectExperienceFormType = {
  items: [
    {
      entryId: 'default_project_experience_1',
      hidden: false,
      projectName: '',
      participantRole: '',
      projectDuration: ['', ''],
      projectInfo: '',
    },
  ],
}
