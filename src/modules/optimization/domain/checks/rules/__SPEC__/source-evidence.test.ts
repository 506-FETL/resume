import { expect, it, vi } from 'vitest'
import { buildResumeSnapshot } from '@/modules/resume/domain/history/build-snapshot'
import { checkSourceEvidence, evidencePath } from '../source-evidence'
import { checkExperienceDates, hasContent } from '../experience-dates'
import type { CheckTarget } from '../../types'

const templateBinding = {
  source: 'official',
  templateId: 'classic',
  templateVersion: 1,
}

const field = {
  section: 'work_experience' as const,
  path: '/items/@a/workInfo',
  entryId: 'a',
  quote: '项目开发',
}

const other = { ...field, path: '/items/@b/workInfo', entryId: 'b' }

it('相同原文必须靠条目身份核实，过期文字与重复证据不会增加核对项', () => {
  const evidence = {
    section: field.section,
    kind: 'ai' as const,
    id: 'ai:work_experience:' + encodeURIComponent(field.path),
    text: field.quote,
  }

  const targets: CheckTarget[] = []
  const add = vi.fn()

  expect(
    evidencePath('ai:work_experience:%ZZ', 'ai', 'work_experience'),
  ).toBeNull()

  checkSourceEvidence(
    (text) => text,
    buildResumeSnapshot({ templateBinding }),
    {
      resolutions: {},
      evidence: [
        { ...evidence, id: 'legacy' },
        { ...evidence, text: '旧文字' },
        evidence,
        evidence,
        {
          ...evidence,
          kind: 'example',
          id: 'example:work_experience:' + encodeURIComponent(other.path),
        },
      ],
    },
    [field, other],
    targets,
    add,
  )

  expect(targets).toEqual([field])
  expect(add).toHaveBeenCalledOnce()

  expect(add).toHaveBeenCalledWith(
    expect.objectContaining({ kind: 'example', targets: [other] }),
  )
})

it('起止年月精度不同且区间重叠时只提示核实先后顺序', () => {
  const snapshot = buildResumeSnapshot({
    templateBinding,
    work_experience: {
      items: [
        {
          entryId: 'a',
          companyName: '公司',
          workDuration: ['2024', '2024-03'],
        },
      ],
    },
  })

  const add = vi.fn()

  checkExperienceDates(
    (text) => text,
    snapshot,
    [field],
    Date.UTC(2026, 0, 1),
    add,
  )

  expect(add).toHaveBeenCalledWith(
    expect.objectContaining({
      id: 'date:ambiguous:work_experience:@a',
      severity: 'warning',
    }),
  )

  expect(
    add.mock.calls.some(([issue]) => issue.id.startsWith('date:order')),
  ).toBe(false)

  expect(hasContent((text) => text, [null, false, {}, '不填'])).toBe(false)
})
