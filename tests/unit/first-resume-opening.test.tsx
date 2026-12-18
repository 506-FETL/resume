import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { FirstResumeOpening } from '@/features/first-resume/opening'

test.each([
  { library: true, title: '开始写第一份简历', entries: ['choose', 'import'] },
  {
    library: false,
    title: '写第一份简历',
    entries: ['import', 'profile', 'blank'],
  },
])('无浏览器时生成「$title」和真实操作入口', ({ library, title, entries }) => {
  const html = renderToStaticMarkup(<FirstResumeOpening library={library} />)

  const buttons = Array.from(
    html.matchAll(/<button [^>]*data-create-entry="([^"]+)"/g),
    (match) => match[1],
  )

  expect(html).toContain(title)
  expect(buttons).toEqual(entries)
  expect(html).toContain('href="/login?redirect=%2Fresume"')

  if (library) {
    expect(html).toContain('aria-label="创建第一份简历"')
    expect(html).toContain('resume-library-scroll')
  } else {
    expect(html).toContain('href="/template"')
  }
})
