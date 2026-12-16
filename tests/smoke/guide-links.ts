import { expect, type Page } from '@playwright/test'
import { articles } from '../../src/guides/articles'
import { samples } from '../../src/guides/samples'

export const guides = [
  '/resume-templates',
  '/resume-examples',
  '/ai-resume-optimization',
  ...samples.map((item) => item.path),
  '/resume-writing',
  ...articles.map((item) => item.path),
]

export async function guideLinks(page: Page, path: string) {
  const links = await page.locator('main a').evaluateAll((items) =>
    items.map((a) => ({
      href: a.getAttribute('href')!,
      download: a.getAttribute('download'),
    })),
  )

  const files = links.filter((link) => link.download !== null)
  const feedback = 'https://github.com/506-FETL/resume/issues'
  const external = links.filter((link) => link.href.startsWith('https:'))
  const pdf = path === '/resume-writing/pdf'

  const expected = pdf
    ? ['十款简历模板文字顺序.csv']
    : path === '/resume-writing/applications'
      ? ['投递记录表.csv']
      : []

  expect(files.map((link) => link.download)).toEqual(expected)

  for (const file of files)
    expect(file.href).toMatch(/^data:text\/csv;charset=utf-8,%EF%BB%BF/i)
  expect(external.map((link) => link.href)).toEqual(pdf ? [feedback] : [])

  return links
    .filter((link) => link.download === null && link.href !== feedback)
    .map((link) => link.href)
}
