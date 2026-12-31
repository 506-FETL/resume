export const IMPORT_MAPPING_VERSION = 1

export const MAX_IMPORT_AI_CHARACTERS = 18_000

export const MAX_IMPORT_AI_LINES = 400

export const IMPORT_BASIC_FIELD_LIMITS = {
  name: 100,
  email: 254,
  phone: 40,
  city: 100,
  jobTitle: 120,
} as const

export const IMPORT_ENTRY_FIELD_LIMITS = {
  title: 200,
  subtitle: 200,
  degree: 80,
  startDate: 40,
  endDate: 40,
} as const

export const IMPORT_ENTRY_SECTIONS = [
  'edu_background',
  'work_experience',
  'internship_experience',
  'project_experience',
  'campus_experience',
] as const

export const IMPORT_TEXT_SECTIONS = [
  'skill_specialty',
  'honors_certificates',
  'self_evaluation',
  'hobbies',
  'job_intent',
] as const

export type EntrySection = (typeof IMPORT_ENTRY_SECTIONS)[number]

export type TextSection = (typeof IMPORT_TEXT_SECTIONS)[number]

/** Zero-based line and UTF-16 offsets; end is exclusive. */
export interface SourceSpan {
  line: number
  start: number
  end: number
}

export interface ImportMapping {
  basics: Partial<Record<keyof typeof IMPORT_BASIC_FIELD_LIMITS, SourceSpan>>
  entries: {
    section: EntrySection
    /** Zero-based, inclusive line range. */
    start: number
    end: number
    fields: Partial<Record<keyof typeof IMPORT_ENTRY_FIELD_LIMITS, SourceSpan>>
  }[]
  sections: {
    section: TextSection
    /** Zero-based, inclusive line range. */
    start: number
    end: number
  }[]
}

export function normalizeImportLines(text: string): string[] {
  return text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.normalize('NFKC').trim())
    .filter(Boolean)
}
