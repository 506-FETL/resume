import { z } from 'zod'

const dateEntrySchema = z.enum([
  '不填',
  '随时到岗',
  '15天内',
  '1个月内',
  '2个月内',
  '3个月内',
  '到岗时间另行商议',
])

export type DateEntry = z.infer<typeof dateEntrySchema>

export const jobIntentFormSchema = z.object({
  jobIntent: z.string().trim(),
  intentionalCity: z.string().trim(),
  expectedSalary: z.number().min(0),
  dateEntry: dateEntrySchema,
})

export type JobIntentFormType = z.infer<typeof jobIntentFormSchema>

export const DEFAULT_JOB_INTENT: JobIntentFormType = {
  jobIntent: '',
  intentionalCity: '',
  expectedSalary: 0,
  dateEntry: '不填',
}
