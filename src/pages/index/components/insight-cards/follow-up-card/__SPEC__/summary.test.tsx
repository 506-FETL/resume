// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { expect, test } from 'vitest'
import { FollowUpCard } from '..'

function summary(days: (number | null)[], total = days.length) {
  const rows = days.map((daysUntil, index) => ({
    id: String(index),
    company: '企业' + index,
    position: '前端',
    status: 'saved' as const,
    statusLabel: '已收藏',
    daysUntil,
  }))

  return render(
    <MemoryRouter>
      <FollowUpCard followUps={rows} total={total} />
    </MemoryRouter>,
  )
}

test('工作台摘要区分逾期、当日与长期未更新，剩余数采用全量统计', () => {
  summary([-3, 0, null], 9)
  expect(screen.getByText('逾期 3 天')).toBeInTheDocument()
  expect(screen.getByText('今天跟进')).toBeInTheDocument()
  expect(screen.getByText('长时间未推进')).toBeInTheDocument()

  expect(screen.getByRole('button', { name: /还有/ })).toHaveTextContent(
    '还有6个待跟进',
  )
})

test('次日和更远日期显示各自时间，全部可见时无需额外入口', () => {
  summary([1, 4])
  expect(screen.getByText('明天跟进')).toBeInTheDocument()
  expect(screen.getByText('4 天后')).toBeInTheDocument()
  expect(screen.getAllByRole('button')).toHaveLength(2)
})

test('空摘要不显示空卡片', () => {
  expect(summary([]).container).toBeEmptyDOMElement()
})
