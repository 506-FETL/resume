import { expect, it } from 'vitest'
import { buildOptimizePrompt } from '../optimize'

it('检测报告只使用宿主传入的本次 UTC 时间', () => {
  const assessedAt = '2026-12-31T23:59:59.999Z'

  const prompt = buildOptimizePrompt(
    {
      rubricVersion: '2.0',
      sections: [],
      scope: {
        evaluatedSections: [],
        ignoredEmptySections: [],
        hasCandidateName: false,
        hasContactMethod: false,
      },
    },
    assessedAt,
  )

  expect(prompt).toContain(`本次检测时间（UTC）：${assessedAt}`)
})
