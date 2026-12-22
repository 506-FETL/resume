import type {
  Finding,
  FixChecklistItem,
} from '@/modules/optimization/contracts/ats'
import type { Page } from '@playwright/test'
import { expect } from '@playwright/test'
import { resumeId, serveCloudResume } from '../fixtures/cloud'
import { openAssistant } from '../fixtures/assistant/actions'
import { ownerId, signIn } from '../../support/playwright/auth'

function issue(
  id: string,
  field: string,
  before: string,
  after: string,
): Finding {
  const locate = {
    path: 'job_intent.' + field,
    fieldLabel: field === 'jobIntent' ? '意向岗位' : '意向城市',
    sectionLabel: '求职意向',
    itemLabel: null,
  }

  return {
    id,
    type: 'text',
    title: '核对' + locate.fieldLabel,
    locate,
    why: { summary: '核对求职意向', evidence: [] },
    fix: {
      summary: '核对简历内容',
      steps: [],
      suggestions: [
        {
          kind: 'replace_value',
          valueType: 'string',
          locate,
          before,
          after,
          reason: '补充求职意向',
          fixed: false,
        },
      ],
    },
  }
}

export async function openTools(
  page: Page,
  baseURL?: string,
  prepare?: (
    cloud: Awaited<ReturnType<typeof serveCloudResume>>,
  ) => void | Promise<void>,
) {
  await signIn(page)
  await openAssistant(page, baseURL)

  const cloud = await serveCloudResume(page)

  cloud.config.basics.name = 'private-name-for-test'
  cloud.config.job_intent.jobIntent = '前端开发'
  cloud.config.work_experience.items[0].companyName = '林间科技'
  cloud.config.work_experience.items[0].workInfo =
    '<p>用 React 实现商品检索。</p><p>重构 React 组件库。</p>'

  await prepare?.(cloud)

  const report = {
    id: 42,
    user_id: ownerId,
    resume_id: resumeId,
    resume: cloud.summary,
    summary: {
      overall_score: 78,
      grade: '良好',
      top_risks: [],
      next_actions: [],
    },
    scores: Object.fromEntries(
      [
        'ats_parsing',
        'format_readability',
        'content_completeness',
        'impact_quantification',
        'job_match',
      ].map((key) => [key, { score: 12, max: 20, rationale: '检查经历' }]),
    ),
    meta: {},
    readabilityIndex: { score: 7, summary: '检查经历' },
    fixChecklist: [] as FixChecklistItem[],
    findings: {
      high: [issue('a', 'jobIntent', '前端开发', '前端开发工程师')],
      medium: [issue('b', 'intentionalCity', '', '待补充：意向城市')],
      low: [],
    },
  }

  let fail = false
  let reads = 0

  page.on('request', (request) => {
    if (request.url().includes('/rest/v1/resume_config?')) reads++
  })

  await page.route('https://p0.invalid/rest/v1/ats?*', (route) => {
    if (route.request().method() === 'PATCH') {
      if (fail)
        return route.fulfill({ status: 400, json: { message: '报告更新失败' } })

      const patch = route.request().postDataJSON()

      if (patch.findings) report.findings = patch.findings
      if (patch.fixChecklist) report.fixChecklist = patch.fixChecklist

      return route.fulfill({ json: { id: report.id } })
    }

    return route.fulfill({ json: [report] })
  })

  await page.goto('/optimize')
  await expect(page.getByRole('button', { name: /修改建议/ })).toBeVisible()
  await expect.poll(() => reads).toBe(1)

  return {
    cloud,
    report,
    reads: () => reads,
    failReport: (value: boolean) => {
      fail = value
    },
  }
}
