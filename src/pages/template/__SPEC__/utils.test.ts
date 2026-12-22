// @vitest-environment jsdom
import { test, expect } from 'vitest'
import { adjacentCard } from '../utils'

test.each([
  ['Home', 5, 0],
  ['End', 1, 7],
  ['ArrowLeft', 0, 0],
  ['ArrowRight', 7, 7],
  ['ArrowUp', 1, 1],
  ['ArrowUp', 4, 1],
  ['ArrowDown', 1, 4],
  ['ArrowDown', 5, 5],
  ['Escape', 1, null],
])(
  '模板键盘导航按实际列数在不完整末行保持合法焦点 %s %i',
  (key, index, target) => {
    const grid = document.createElement('div')

    grid.style.gridTemplateColumns = '110px 110px 110px'
    document.body.append(grid)

    const result = adjacentCard(key, index, 8, grid)

    grid.remove()
    expect(result).toBe(target)
  },
)
