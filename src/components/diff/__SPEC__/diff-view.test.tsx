// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { it, expect } from 'vitest'
import { computeLineDiff, diffStat, toLines } from '../compute-line-diff'
import { DiffView, DiffStat } from '../diff-view'

it('重复行不丢失，按增删两种路径可以还原各自原文', () => {
  for (const [before, after] of [
    ['甲\n甲\n乙', '序\n甲\n乙\n尾'],
    ['a\nb\nc', 'a'],
    ['x', 'y\nx'],
  ]) {
    const lines = computeLineDiff(before, after)

    expect(
      lines
        .filter((line) => line.type !== 'add')
        .map((line) => line.text)
        .join('\n'),
    ).toBe(before)

    expect(
      lines
        .filter((line) => line.type !== 'remove')
        .map((line) => line.text)
        .join('\n'),
    ).toBe(after)
  }

  expect(diffStat(computeLineDiff('甲\n甲\n乙', '序\n甲\n乙\n尾'))).toEqual({
    additions: 2,
    deletions: 1,
  })
})

it('空值与空文本一致，结构化数据只统计变化行且无差异时隐藏统计', () => {
  const { rerender, container } = render(
    <DiffStat {...diffStat(computeLineDiff(null, ''))} />,
  )

  expect(container).toBeEmptyDOMElement()
  expect(toLines(null)).toEqual(['（空）'])

  const before = { name: '旧' }
  const after = { name: '新' }

  rerender(
    <>
      <DiffView before={before} after={after} />
      <DiffStat {...diffStat(computeLineDiff(before, after))} />
    </>,
  )

  for (const text of ['"name": "旧"', '"name": "新"', '+1', '-1'])
    expect(screen.getByText(text)).toBeInTheDocument()
})
