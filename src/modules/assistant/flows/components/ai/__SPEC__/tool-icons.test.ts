import { renderToStaticMarkup } from 'react-dom/server'
import { it, expect } from 'vitest'
import { getToolCategoryIcon, formatToolName } from '../tool-icons'

it('工具分类别名映射到内置图标，自定义入口按传入尺寸展示，无图标返回空', () => {
  const markup = (name: string) =>
    renderToStaticMarkup(getToolCategoryIcon(name))

  expect(markup('calendar')).toContain('googlecalendar.webp')
  expect(markup(' Google-Calendar ')).toContain('<img')
  expect(markup('简历')).toContain('<svg')
  expect(markup('custom')).toBe('')

  const custom = renderToStaticMarkup(
    getToolCategoryIcon(
      'custom',
      { showBackground: false, width: 24 },
      '/custom.svg',
    ),
  )

  expect(custom).toContain('width="24"')
  expect(custom).not.toContain('<div')
  expect(formatToolName('read_PROFILE')).toBe('Read Profile')
})
