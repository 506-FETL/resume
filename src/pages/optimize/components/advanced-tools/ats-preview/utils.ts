import type { AtsPreviewResult, TextCheck } from './types'
import type { ResumeSchema } from '@/modules/resume/contracts/schema/form'
import { getResumeSections } from '../analysis-rules/resume'

function check(label: string, hint?: string): TextCheck {
  return { label, passed: !hint, hint }
}

export function buildAtsPreview(resume: ResumeSchema): AtsPreviewResult {
  const sections = getResumeSections(resume)

  const plainText = sections
    .map((section) =>
      ['【' + section.label + '】', ...section.lines].join('\n'),
    )
    .join('\n\n')

  const phone = resume.basics.phone?.trim()
  const email = resume.basics.email?.trim()
  const hasPhone = Boolean(phone && phone.replace(/\D/g, '').length >= 7)
  const hasEmail = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email ?? '')
  const name = resume.basics.name?.trim()
  const hasName = Boolean(name && name.toLowerCase() !== 'granular resume')

  const experiences = sections.filter((section) =>
    section.key.endsWith('_experience'),
  )

  const hasDescription = experiences.some((section) => section.samples?.length)

  const placeholder = plainText.match(
    /待补充|待填写|待确认|请填写|\bTODO\b/i,
  )?.[0]

  const contactIssue =
    email && !hasEmail
      ? '邮箱格式有误'
      : phone && !hasPhone
        ? '电话号码不足 7 位'
        : !hasPhone && !hasEmail
          ? '请填写电话或邮箱'
          : undefined

  return {
    plainText,
    checks: [
      check('姓名', hasName ? undefined : '未填写姓名'),
      check('联系方式', contactIssue),
      check(
        '求职意向',
        resume.job_intent.jobIntent.trim() ? undefined : '未填写意向岗位',
      ),
      check('经历描述', hasDescription ? undefined : '缺少经历详情'),
      check('待填文字', placeholder ? '仍有“' + placeholder + '”' : undefined),
    ],
  }
}
