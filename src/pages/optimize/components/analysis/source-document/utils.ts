import type { ResumeSchema } from '@/modules/resume/contracts/schema/form'
import type { Finding, FindingsGroup, Severity } from '../../../types'
import {
  buildAtsAssessmentInput,
  isMeaningfulAtsValue,
} from '@/modules/optimization/domain/ats/assessment-input'
import { isAtsFindingPending } from '@/modules/optimization/domain/ats/status'
import { resumeHtmlToText } from '@/lib/html/resume-text'
import get from 'es-toolkit/compat/get'
import toPath from 'es-toolkit/compat/toPath'
import {
  normalizeDateRange,
  normalizeDateToken,
} from '../../advanced-tools/analysis-rules/text'
import {
  FORM_DATA_KEYS,
  SECTION_LABELS,
} from '@/modules/resume/contracts/fields'
import { FIELD_LABEL_MAP } from '../../../const'

export interface Issue {
  id: string
  severity: Severity
  finding: Finding
  done: boolean
  paths: string[]
}

export function reviewIssues(findings?: FindingsGroup): Issue[] {
  if (!findings) return []

  return (['high', 'medium', 'low'] as const).flatMap((severity) =>
    findings[severity].map((finding) => {
      const targets = [
        ...finding.fix.suggestions.filter((s) => !s.fixed),
        finding,
        ...finding.why.evidence,
        ...finding.fix.suggestions,
      ]

      return {
        id: severity + ':' + finding.id,
        severity,
        finding,
        done: !isAtsFindingPending(finding),
        paths: [
          ...new Set(
            targets
              .map((item) => toPath(item.locate.path).join('.'))
              .filter(Boolean),
          ),
        ],
      }
    }),
  )
}

interface Field {
  path: string
  text: string
  label: string
  key: string
  block: boolean
}

interface Section {
  key: string
  label: string
  groups: Field[][]
}

function field(path: string, label: string, value: unknown): Field {
  const key = path.split('.').at(-1) ?? ''
  const block = /Info$|^(description|content)$/.test(key)
  let text = ''

  if (isMeaningfulAtsValue(value)) {
    if (Array.isArray(value))
      text = normalizeDateRange(value).filter(Boolean).join(' – ')
    else if (block) text = resumeHtmlToText(String(value)).trim()
    else if (key === 'birthMonth') text = normalizeDateToken(String(value))
    else text = String(value).trim()
  }

  if (path === 'basics.name' && text.toLowerCase() === 'granular resume')
    text = ''

  return { path, key, text, label, block }
}

export function documentSections(resume: ResumeSchema, issues: Issue[]) {
  const included = new Set(issues.flatMap((issue) => issue.paths))
  const result: Section[] = []
  const { sections } = buildAtsAssessmentInput(resume)

  for (const key of FORM_DATA_KEYS) {
    const section = sections.find((s) => s.key === key)
    const groups: Field[][] = []

    if (key === 'application_info') {
      groups.push([
        field(
          'application_info.applicationSchool',
          FIELD_LABEL_MAP.applicationSchool,
          resume.application_info.applicationSchool,
        ),
        field(
          'application_info.applicationMajor',
          FIELD_LABEL_MAP.applicationMajor,
          resume.application_info.applicationMajor,
        ),
      ])
    }

    for (const item of section?.items ?? []) {
      const entry = toPath(item.fields[0]?.locate.path ?? '').slice(0, -1)

      // ATS 的路径基于原始数组下标，隐藏条目后也不能重新编号。
      if (item.sourceIndex !== null && get(resume, [...entry, 'hidden']))
        continue

      const fields = item.fields.map(({ locate, rawValue }) =>
        field(toPath(locate.path).join('.'), locate.fieldLabel, rawValue),
      )

      if (key === 'basics') {
        for (const attr of [
          'gender',
          'birthMonth',
          'nativePlace',
          'nation',
          'politicalStatus',
          'maritalStatus',
          'heightCm',
          'weightKg',
        ] as const)
          fields.push(
            field('basics.' + attr, FIELD_LABEL_MAP[attr], resume.basics[attr]),
          )
      }

      groups.push(fields)
    }

    if (key === 'job_intent') {
      const values = groups[0] ?? []

      for (const attr of [
        'jobIntent',
        'intentionalCity',
        'dateEntry',
        'expectedSalary',
      ]) {
        const path = 'job_intent.' + attr

        if (included.has(path) && !values.some((item) => item.path === path))
          values.push(
            field(
              path,
              attr === 'jobIntent' ? '意向岗位' : FIELD_LABEL_MAP[attr],
              null,
            ),
          )
      }

      groups[0] = values
    }

    const visible = groups
      .map((group) =>
        group.filter((item) => item.text || included.has(item.path)),
      )
      .filter((group) => group.length)

    if (visible.length)
      result.push({ key, label: SECTION_LABELS[key], groups: visible })
  }

  return result
}

export function targetsForPath(issues: Issue[], path: string) {
  return issues.filter((issue) =>
    issue.paths.some(
      (target) => path === target || path.startsWith(target + '.'),
    ),
  )
}

export function evidenceExcerpt(issue: Issue, path: string, text: string) {
  const quote = issue.finding.why.evidence
    .find((item) => toPath(item.locate.path).join('.') === path)
    ?.text?.trim()

  if (!quote || !text.includes(quote)) return null

  return quote
}
