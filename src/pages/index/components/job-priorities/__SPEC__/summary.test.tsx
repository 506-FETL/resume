// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { expect, test, vi } from 'vitest'
import JobPriorities from '..'
import { EMPTY_DASHBOARD_JOBS } from '../../../hooks/dashboard-insights/jobs'
import type { DashboardResources } from '../../../insights'

function summary(data: DashboardResources['jobs']['data']) {
  return render(
    <MemoryRouter>
      <JobPriorities
        resource={{
          data,
          loading: false,
          error: null,
          hasLoaded: true,
          retry: vi.fn(),
        }}
      />
    </MemoryRouter>,
  )
}

test('到期跟进使用总数和真实日期，点击摘要定位到对应的岗位', () => {
  summary({
    ...EMPTY_DASHBOARD_JOBS,
    pending: 9,
    followUps: [
      {
        id: 'a',
        company: '青山',
        position: '前端',
        next_action_date: '2026-12-21',
        next_action: '联系招聘方',
      },
      {
        id: 'b',
        company: '星河',
        position: '研发',
        next_action_date: null,
        next_action: null,
      },
    ],
  })

  const all = screen.getByRole('link', { name: '查看全部到期跟进' })

  expect(all).toHaveTextContent('到期跟进9')
  expect(all).toHaveAttribute('href', '/tracker')

  expect(
    screen.getByRole('link', { name: /青山.*2026-12-21.*联系招聘方/ }),
  ).toHaveAttribute('href', '/tracker?jobId=a&tab=follow-up')

  expect(
    screen.getByRole('link', { name: /星河.*长时间未推进/ }),
  ).toHaveAttribute('href', '/tracker?jobId=b&tab=follow-up')
})

test('没有提醒时默认收起，避免展示空岗位', () => {
  summary(EMPTY_DASHBOARD_JOBS)

  expect(screen.getByRole('button', { name: /暂无提醒/ })).toHaveAttribute(
    'aria-expanded',
    'false',
  )

  expect(screen.queryByRole('link', { name: '跟进岗位' })).toBeNull()
})
