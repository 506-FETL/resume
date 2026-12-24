import type {
  Finding,
  FindingsGroup,
  FixChecklistItem,
} from '@/modules/optimization/contracts/ats'
import type { suggestionChanges } from '@/modules/optimization/domain/ats/result/persisted-findings'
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
      low: [] as Finding[],
    },
  }

  let fail = false
  let reads = 0
  const rpc = 'https://p0.invalid/rest/v1/rpc/'

  type Changes = ReturnType<typeof suggestionChanges>

  const target = { p_report: report.id, p_resume: resumeId }
  let pending: Array<{ ticket: string; change: Changes[number] }> = []
  const recoveries: string[][] = []

  function applyChanges(changes: Changes) {
    const next: FindingsGroup = structuredClone(report.findings)

    expect(changes.length).toBeGreaterThan(0)

    for (const { id, severity, finding, index, expected, after } of changes) {
      const row = next[severity][finding]

      expect(row.id).toBe(id)
      expect(index).not.toBeNull()

      const suggestion = row.fix.suggestions[index!]

      expect(suggestion).toEqual(expected)
      suggestion.after = after
      suggestion.fixed = true
    }

    return next
  }

  page.on('request', (request) => {
    if (request.url().includes('/rest/v1/resume_config?')) reads++
  })

  await page.route('https://p0.invalid/rest/v1/ats?*', (route) => {
    expect(route.request().method()).toBe('GET')

    return route.fulfill({ json: [report] })
  })

  await page.route('https://p0.invalid/rest/v1/resume_config?*', (route) => {
    const params = new URL(route.request().url()).searchParams

    if (
      !params.get('select')?.includes('reports:ats!') ||
      !params.has('resume_id')
    )
      return route.fallback()

    expect(route.request().method()).toBe('GET')
    expect(params.get('resume_id')).toBe('eq.' + resumeId)
    expect(params.get('reports.user_id')).toBe('eq.' + ownerId)
    expect(params.get('reports.limit')).toBe('1')

    const { resume, ...details } = report

    return route.fulfill({ json: [{ ...resume, reports: [details] }] })
  })

  await page.route(rpc + 'pending_ats_progress', (route) => {
    expect(route.request().postDataJSON()).toEqual(target)

    return route.fulfill({
      json: pending.map(({ ticket, change }) => ({
        ticket,
        title: report.findings[change.severity][change.finding].title,
        available: true,
      })),
    })
  })

  await page.route(rpc + 'recover_ats_progress', (route) => {
    const tickets = pending.map(({ ticket }) => ticket)

    expect(tickets.length).toBeGreaterThan(0)

    expect(route.request().postDataJSON()).toEqual({
      ...target,
      p_tickets: tickets,
    })

    recoveries.push(tickets)
    report.findings = applyChanges(pending.map(({ change }) => change))
    pending = []

    return route.fulfill({ json: report.findings })
  })

  await page.route(rpc + 'save_resume_with_ats_progress', (route) => {
    const call = route.request().postDataJSON()

    expect(call).toMatchObject({
      p_user_id: ownerId,
      p_resume_id: resumeId,
      p_report: report.id,
    })

    const findings = applyChanges(call.p_changes)
    const receipt = cloud.saveDocument(call)

    if (receipt.status) return route.fulfill(receipt)
    if (fail) {
      pending = call.p_changes.map((change: Changes[number]) => ({
        ticket: crypto.randomUUID(),
        change,
      }))
    } else report.findings = findings

    const ats = fail ? { status: 'pending' } : { status: 'saved', findings }

    return route.fulfill({ json: { ...receipt.json, ats } })
  })

  await page.route(rpc + 'apply_ats_suggestions', (route) => {
    const call = route.request().postDataJSON()

    expect(call).toMatchObject(target)

    if (fail)
      return route.fulfill({ status: 400, json: { message: '报告更新失败' } })

    report.findings = applyChanges(call.p_changes)
    pending = []

    return route.fulfill({ json: report.findings })
  })

  await page.route(rpc + 'set_ats_checklist_progress', (route) => {
    const call = route.request().postDataJSON()

    expect(call).toMatchObject(target)

    if (fail)
      return route.fulfill({ status: 400, json: { message: '报告更新失败' } })

    const item = report.fixChecklist.find((row) => row.id === call.p_item)

    if (!item) throw new Error('清单项不存在')

    item.isDone = call.p_done

    return route.fulfill({ json: item })
  })

  await page.goto('/optimize')
  await expect(page.getByRole('button', { name: /修改建议/ })).toBeVisible()
  await expect.poll(() => reads).toBe(1)

  return {
    cloud,
    report,
    recoveries,
    reads: () => reads,
    failReport: (value: boolean) => {
      fail = value
    },
  }
}
