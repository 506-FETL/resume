import { getResumeSections } from '../../shared/resume'
import { stableSerialize } from '@/lib/supabase/resume/history/snapshot'
import type { ResumeSchema } from '@/lib/schema'

export { jobTerms } from '@/lib/resume-checks/job-terms'

export function comparisonSections(resume: ResumeSchema) {
  return Object.fromEntries(
    getResumeSections(resume)
      .filter((section) => section.key !== 'basics')
      .map(({ key, lines }) => [key, lines]),
  )
}

// 仅用于判断上次分析的输入是否已变化，本地记录里无需再存一份简历正文。
export function resumeStamp(resume: ResumeSchema) {
  const text = stableSerialize(comparisonSections(resume))

  let hash = 2166136261

  for (let i = 0; i < text.length; i++)
    hash = Math.imul(hash ^ text.charCodeAt(i), 16777619)

  return hash.toString(36)
}
