// @vitest-environment jsdom
import { expect, test } from 'vitest'
import { renderGuides } from '../../src/guides/render'

test('开发服务器和静态构建共用的公开页头包含站点图标', () => {
  const pages = renderGuides('http://localhost')

  expect(pages.map((page) => page.path)).toContain('/resume-examples')

  for (const page of pages) {
    const head = document.createElement('head')

    head.innerHTML = page.head

    const icons = head.querySelectorAll('link[rel="icon"]')

    expect(icons, page.path).toHaveLength(1)
    expect(icons[0].getAttribute('href')).toBe('/favicon.svg')
    expect(icons[0].getAttribute('type')).toBe('image/svg+xml')
  }
})
