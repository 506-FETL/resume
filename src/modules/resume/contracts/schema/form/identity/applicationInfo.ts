import { z } from 'zod'

export const applicationInfoForm = z.object({
  applicationSchool: z.string().trim().default(''),
  applicationMajor: z.string().trim().default(''),
})

export type ApplicationInfoFormType = z.infer<typeof applicationInfoForm>

export const DEFAULT_APPLICATION_INFO: ApplicationInfoFormType = {
  applicationSchool: '',
  applicationMajor: '',
}
