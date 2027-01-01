import type { ResumeSchema } from '@/modules/resume/contracts/schema/form'
import { isMeaningfulAtsValue } from '@/modules/optimization/domain/ats/assessment-input/fields'
import { resumeHtmlToText } from '@/lib/html/resume-text'
import { SECTION_LABELS } from '@/modules/resume/contracts/fields'
import { FIELD_LABELS } from '@/modules/resume/contracts/field-labels'
import {
  isStructurallyEmpty,
  normalizeDateRange,
  normalizeDateToken,
  normalizeInlineText,
  normalizeMultilineText,
} from './text'

export interface WritingSample {
  key: string
  label: string
  detail: string
  text: string
}

export interface ResumeSection {
  key: keyof ResumeSchema
  label: string
  lines: string[]
  samples?: WritingSample[]
}

function richText(value: string) {
  return normalizeMultilineText(resumeHtmlToText(value))
}

function buildExperienceBlock(
  key: keyof ResumeSchema,
  entries: Array<{
    entryId: string
    heading: string
    subheading: string[]
    duration: string[]
    description: string
  }>,
) {
  const label = SECTION_LABELS[key]
  const samples: WritingSample[] = []

  const lines = entries.flatMap((entry, index) => {
    const metaParts = [...entry.subheading, ...entry.duration.filter(Boolean)]
    const metaLine = metaParts.filter(Boolean).join(' | ')

    const text = richText(entry.description)
    const descriptionLines = text.split('\n').filter(Boolean)

    const heading = normalizeInlineText(entry.heading)

    const title =
      heading || entry.subheading.find(Boolean) || '第 ' + (index + 1) + ' 条'

    const detail = [
      ...entry.subheading.filter((part) => part && part !== title),
      entry.duration.filter(Boolean).join(' – '),
    ]
      .filter(Boolean)
      .join(' · ')

    if (text)
      samples.push({
        key: key + ':' + entry.entryId,
        label: label + ' · ' + title,
        detail,
        text,
      })

    return [
      heading ? `${index + 1}. ${heading}` : '',
      metaLine ? `   ${metaLine}` : '',
      ...descriptionLines.map((line) => `   - ${line}`),
    ].filter(Boolean)
  })

  return { key, label, lines, samples }
}

const sectionsByResume = new WeakMap<ResumeSchema, ResumeSection[]>()

export function getResumeSections(resume: ResumeSchema) {
  const cached = sectionsByResume.get(resume)

  if (cached) return cached

  const sections = readSections(resume).filter(
    (section) => section.lines.length,
  )

  sectionsByResume.set(resume, sections)

  return sections
}

function readSections(resume: ResumeSchema): ResumeSection[] {
  const candidateName = normalizeInlineText(resume.basics.name)

  const basicsLines = [
    [
      '姓名',
      candidateName.toLowerCase() === 'granular resume' ? '' : candidateName,
    ],
    ['电话', normalizeInlineText(resume.basics.phone)],
    ['邮箱', normalizeInlineText(resume.basics.email)],
    [
      '工作年限',
      resume.basics.workYears === '不填' ? '' : resume.basics.workYears,
    ],
    ['性别', resume.basics.gender === '不填' ? '' : resume.basics.gender],
    [
      '婚姻状况',
      resume.basics.maritalStatus === '不填' ? '' : resume.basics.maritalStatus,
    ],
    ['身高', resume.basics.heightCm ? resume.basics.heightCm + ' cm' : ''],
    ['体重', resume.basics.weightKg ? resume.basics.weightKg + ' kg' : ''],
    ['出生年月', normalizeDateToken(resume.basics.birthMonth)],
    ['籍贯', resume.basics.nativePlace],
    ['民族', resume.basics.nation],
    [
      '政治面貌',
      resume.basics.politicalStatus === '不填'
        ? ''
        : resume.basics.politicalStatus,
    ],
  ]
    .filter(([, value]) => !isStructurallyEmpty(value))
    .map(([label, value]) => `${label}：${value}`)

  const customFieldLines = (resume.basics.customFields ?? [])
    .filter((item): item is NonNullable<typeof item> => Boolean(item))
    .map((item) => ({
      label: normalizeInlineText(item.label),
      value: normalizeInlineText(item.value),
    }))
    .filter((item) => item.label || item.value)
    .map((item) => `${item.label || '自定义字段'}：${item.value}`)

  const jobIntentLines = [
    ['意向岗位', resume.job_intent.jobIntent],
    ['意向城市', resume.job_intent.intentionalCity],
    [
      '期望薪资',
      resume.job_intent.expectedSalary > 0
        ? `${resume.job_intent.expectedSalary}`
        : '',
    ],
    [
      '到岗时间',
      resume.job_intent.dateEntry === '不填' ? '' : resume.job_intent.dateEntry,
    ],
  ]
    .filter(([, value]) => !isStructurallyEmpty(value))
    .map(([label, value]) => `${label}：${value}`)

  const applicationInfoLines = [
    [FIELD_LABELS.applicationSchool, resume.application_info.applicationSchool],
    [FIELD_LABELS.applicationMajor, resume.application_info.applicationMajor],
  ]
    .filter(([, value]) => !isStructurallyEmpty(value))
    .map(([label, value]) => `${label}：${value}`)

  const educationBlock = buildExperienceBlock(
    'edu_background',
    resume.edu_background.items
      .filter(
        (item) =>
          !item.hidden &&
          [
            item.schoolName,
            item.professional,
            item.degree,
            item.duration,
            item.eduInfo,
          ].some(isMeaningfulAtsValue),
      )
      .map((item) => ({
        entryId: item.entryId,
        heading: item.schoolName,
        subheading: [
          normalizeInlineText(item.professional),
          item.degree === '不填' ? '' : item.degree,
        ],
        duration: normalizeDateRange(item.duration),
        description: item.eduInfo,
      })),
  )

  const workBlock = buildExperienceBlock(
    'work_experience',
    resume.work_experience.items
      .filter(
        (item) =>
          !item.hidden &&
          [
            item.companyName,
            item.position,
            item.workDuration,
            item.workInfo,
          ].some(isMeaningfulAtsValue),
      )
      .map((item) => ({
        entryId: item.entryId,
        heading: item.companyName,
        subheading: [item.position],
        duration: normalizeDateRange(item.workDuration),
        description: item.workInfo,
      })),
  )

  const internshipBlock = buildExperienceBlock(
    'internship_experience',
    resume.internship_experience.items
      .filter(
        (item) =>
          !item.hidden &&
          [
            item.companyName,
            item.position,
            item.internshipDuration,
            item.internshipInfo,
          ].some(isMeaningfulAtsValue),
      )
      .map((item) => ({
        entryId: item.entryId,
        heading: item.companyName,
        subheading: [item.position],
        duration: normalizeDateRange(item.internshipDuration),
        description: item.internshipInfo,
      })),
  )

  const campusBlock = buildExperienceBlock(
    'campus_experience',
    resume.campus_experience.items
      .filter(
        (item) =>
          !item.hidden &&
          [item.experienceName, item.role, item.duration, item.campusInfo].some(
            isMeaningfulAtsValue,
          ),
      )
      .map((item) => ({
        entryId: item.entryId,
        heading: item.experienceName,
        subheading: [item.role],
        duration: normalizeDateRange(item.duration),
        description: item.campusInfo,
      })),
  )

  const projectBlock = buildExperienceBlock(
    'project_experience',
    resume.project_experience.items
      .filter(
        (item) =>
          !item.hidden &&
          [
            item.projectName,
            item.participantRole,
            item.projectDuration,
            item.projectInfo,
          ].some(isMeaningfulAtsValue),
      )
      .map((item) => ({
        entryId: item.entryId,
        heading: item.projectName,
        subheading: [item.participantRole],
        duration: normalizeDateRange(item.projectDuration),
        description: item.projectInfo,
      })),
  )

  const skillLines = [
    richText(resume.skill_specialty.description),
    ...resume.skill_specialty.skills
      .filter((skill) => !skill.hidden && normalizeInlineText(skill.label))
      .map((skill) => `${skill.label} (${skill.proficiencyLevel})`),
  ].filter(Boolean)

  const certificateLines = [
    richText(resume.honors_certificates.description),
    ...resume.honors_certificates.certificates
      .filter((item) => !item.hidden)
      .map((item) => normalizeInlineText(item.name))
      .filter(Boolean)
      .map((name) => `- ${name}`),
  ].filter(Boolean)

  const selfEvaluationLines = richText(resume.self_evaluation.content)
    .split('\n')
    .filter(Boolean)

  const hobbyLines = [
    richText(resume.hobbies.description),
    ...resume.hobbies.hobbies
      .filter((item) => !item.hidden)
      .map((item) => normalizeInlineText(item.name))
      .filter(Boolean)
      .map((name) => `- ${name}`),
  ].filter(Boolean)

  return [
    {
      key: 'basics' as const,
      label: SECTION_LABELS.basics,
      lines: [...basicsLines, ...customFieldLines],
    },
    {
      key: 'job_intent' as const,
      label: SECTION_LABELS.job_intent,
      lines: jobIntentLines,
    },
    {
      key: 'application_info' as const,
      label: SECTION_LABELS.application_info,
      lines: applicationInfoLines,
    },
    educationBlock,
    workBlock,
    internshipBlock,
    campusBlock,
    projectBlock,
    {
      key: 'skill_specialty' as const,
      label: SECTION_LABELS.skill_specialty,
      lines: skillLines,
    },
    {
      key: 'honors_certificates' as const,
      label: SECTION_LABELS.honors_certificates,
      lines: certificateLines,
    },
    {
      key: 'self_evaluation' as const,
      label: SECTION_LABELS.self_evaluation,
      lines: selfEvaluationLines,
    },
    {
      key: 'hobbies' as const,
      label: SECTION_LABELS.hobbies,
      lines: hobbyLines,
    },
  ]
}
