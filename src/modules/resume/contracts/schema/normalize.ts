import { FORM_DATA_KEYS } from '../fields'
import type { ResumeSchema } from './form'
import { ensureResumeEntryIds, ensureResumeSectionEntryIds } from './entry-id'
import { DEFAULT_APPLICATION_INFO } from './form/identity/applicationInfo'
import { DEFAULT_BASICS } from './form/identity/basic'
import { DEFAULT_CAMPUS_EXPERIENCE } from './form/experience/campusExperience'
import { DEFAULT_EDU_BACKGROUND } from './form/experience/eduBackground'
import { DEFAULT_HOBBIES } from './form/qualifications/hobbies'
import { DEFAULT_HONORS_CERTIFICATES } from './form/qualifications/honorsCertificates'
import { DEFAULT_INTERNSHIP_EXPERIENCE } from './form/experience/internshipExperience'
import { DEFAULT_JOB_INTENT } from './form/identity/jobIntent'
import { DEFAULT_PROJECT_EXPERIENCE } from './form/experience/projectExperience'
import { DEFAULT_SELF_EVALUATION } from './form/qualifications/selfEvaluation'
import { DEFAULT_SKILL_SPECIALTY } from './form/qualifications/skillSpecialty'
import { DEFAULT_WORK_EXPERIENCE } from './form/experience/workExperience'

export const RESUME_FORM_DEFAULTS: ResumeSchema = {
  basics: DEFAULT_BASICS,
  job_intent: DEFAULT_JOB_INTENT,
  application_info: DEFAULT_APPLICATION_INFO,
  edu_background: DEFAULT_EDU_BACKGROUND,
  work_experience: DEFAULT_WORK_EXPERIENCE,
  internship_experience: DEFAULT_INTERNSHIP_EXPERIENCE,
  campus_experience: DEFAULT_CAMPUS_EXPERIENCE,
  project_experience: DEFAULT_PROJECT_EXPERIENCE,
  skill_specialty: DEFAULT_SKILL_SPECIALTY,
  honors_certificates: DEFAULT_HONORS_CERTIFICATES,
  self_evaluation: DEFAULT_SELF_EVALUATION,
  hobbies: DEFAULT_HOBBIES,
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function cloneValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => cloneValue(item))
  }

  if (isRecord(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, cloneValue(item)]),
    )
  }

  return value
}

function mergeWithDefaults(value: unknown, defaultValue: unknown): unknown {
  if (Array.isArray(defaultValue)) {
    return Array.isArray(value)
      ? value.map((item) => cloneValue(item))
      : defaultValue.map((item) => cloneValue(item))
  }

  if (isRecord(defaultValue)) {
    const source = isRecord(value) ? value : {}
    const result = cloneValue(source) as Record<string, unknown>

    for (const [key, itemDefault] of Object.entries(defaultValue)) {
      result[key] = mergeWithDefaults(source[key], itemDefault)
    }

    return result
  }

  return value == null ? defaultValue : value
}

export function normalizeResumeSection<K extends keyof ResumeSchema>(
  key: K,
  value: unknown,
): ResumeSchema[K] {
  const normalized = mergeWithDefaults(
    value,
    RESUME_FORM_DEFAULTS[key],
  ) as ResumeSchema[K]

  return ensureResumeSectionEntryIds(key, normalized)
}

export function normalizeResumeFormData(value: unknown): ResumeSchema {
  const source = isRecord(value) ? value : {}

  const normalized = Object.fromEntries(
    FORM_DATA_KEYS.map((key) => [
      key,
      normalizeResumeSection(key, source[key]),
    ]),
  ) as ResumeSchema

  return ensureResumeEntryIds(normalized)
}
