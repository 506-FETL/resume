// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { beforeEach, it, expect, vi } from 'vitest'
import {
  ChartContainer,
  ChartLegendContent,
  ChartTooltipContent,
} from '../chart'

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(0, 0, 320, 200),
  )
})

it('图例和提示按数据键解析标签，保留零值并忽略隐藏系列', () => {
  const config = {
    done: { label: '已完成', theme: { light: 'red', dark: 'blue' } },
    hidden: { label: '不展示' },
  }

  const { container } = render(
    <ChartContainer id='stats' config={config}>
      <div>
        <ChartLegendContent
          payload={[
            { dataKey: 'done', value: 'done', color: 'red' },
            { type: 'none', value: 'hidden', dataKey: 'hidden' },
          ]}
        />
        <ChartTooltipContent
          active
          label='本月'
          nameKey='series'
          payload={[
            {
              graphicalItemId: 'count',
              name: 'count',
              value: 0,
              payload: { series: 'done', fill: 'red' },
            },
          ]}
        />
      </div>
    </ChartContainer>,
  )

  expect(screen.getAllByText('已完成')).toHaveLength(2)
  expect(screen.queryByText('不展示')).toBeNull()
  expect(screen.getByText('0')).toBeInTheDocument()
  expect(screen.getByText('本月')).toBeInTheDocument()

  expect(container.querySelector('style')?.textContent).toContain(
    '--color-done: blue',
  )
})

it('单系列支持自定义提示格式，非活动状态不展示数据', () => {
  const view = (active: boolean) => (
    <ChartContainer config={{ count: { label: '数量' } }}>
      <div>
        <ChartTooltipContent
          active={active}
          labelKey='name'
          indicator='line'
          payload={[{ graphicalItemId: 'count', name: 'count', value: 3 }]}
          labelFormatter={(label) => '本月' + label}
          formatter={(value) => value + ' 份'}
        />
      </div>
    </ChartContainer>
  )

  const { rerender } = render(view(false))

  expect(screen.queryByText('3 份')).toBeNull()
  rerender(view(true))
  expect(screen.getByText('3 份')).toBeInTheDocument()
})
