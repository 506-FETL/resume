// @vitest-environment jsdom
import type { ResumeCheckIssue } from '@/modules/optimization/domain/checks/types'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { ExportSummary } from '../components/dialog-content/summary'

const example: ResumeCheckIssue = {
  id: 'example:basics:section',
  section: 'basics',
  kind: 'example',
  severity: 'warning',
  source: 'rule',
  title: '这处内容仍与示例相同',
  detail: '请确认示例电话。',
  targets: [{ section: 'basics', path: '/phone', quote: '13800000000' }],
  signature: 'example',
  resolved: false,
}

const completed = {
  rules: 'ready',
  source: 'ready',
  proofread: 'idle',
  disabled: false,
  viewChecks: vi.fn(),
} as const

test('摘要只突出未处理项，查看示例时定位第一项，完整结果保留已处理项目和来源', async () => {
  const user = userEvent.setup()
  const viewChecks = vi.fn()

  render(
    <ExportSummary
      {...completed}
      issues={[
        example,
        { ...example, id: 'old', title: '已核实的电话', resolved: true },
      ]}
      aiEvidence={[
        { section: 'job_intent', path: '/position', quote: '产品设计师' },
      ]}
      viewChecks={viewChecks}
    />,
  )

  expect(screen.getByText('还有 1 处示例内容')).toBeVisible()
  expect(screen.queryByText(/错误 0|建议 0/)).toBeNull()
  expect(screen.queryByText(/已核实的电话/)).toBeNull()
  await user.click(screen.getByRole('button', { name: '逐项查看' }))
  expect(viewChecks).toHaveBeenCalledWith('warning', example.id)
  await user.click(screen.getByRole('button', { name: '查看完整检查结果' }))
  expect(screen.getByText(/错误 0 · 待核对 1 · 建议 0/)).toBeVisible()
  expect(screen.getByText(/已核实的电话（已处理）/)).toBeVisible()
  expect(screen.getByText(/AI 来源.*产品设计师/)).toBeVisible()
})

test.each([
  ['loading', 'checking', '正在检查当前简历'],
  ['error', 'ready', '来源记录读取失败'],
  ['ready', 'error', '本地检查未完成'],
] as const)(
  '来源 %s、本地检查 %s 时不把未知结果当作零项',
  async (source, rules, expected) => {
    const user = userEvent.setup()

    render(
      <ExportSummary
        {...completed}
        issues={[]}
        aiEvidence={[]}
        rules={rules}
        source={source}
      />,
    )

    expect(screen.getByText(new RegExp(expected))).toBeVisible()
    await user.click(screen.getByRole('button', { name: '查看完整检查结果' }))
    expect(screen.queryByText(/错误 0|未发现待处理问题|未记录 AI/)).toBeNull()

    if (source === 'error' || rules === 'error') {
      await user.click(screen.getByRole('button', { name: '前往检查并重试' }))
      expect(completed.viewChecks).toHaveBeenCalledWith('all')
    }
  },
)
