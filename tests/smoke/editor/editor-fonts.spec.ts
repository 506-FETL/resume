import { expect, test } from '@playwright/test'
import { createExample } from '../../support/playwright/editor-example'
import { serveTemplate } from '../../support/playwright/template'

test('生产包的简历预览和富文本共用一套中文字体声明', async ({
  page,
  baseURL,
}) => {
  const stylesheets: string[] = []

  page.on('request', (request) => {
    if (request.resourceType() === 'stylesheet')
      stylesheets.push(new URL(request.url()).pathname)
  })

  await createExample(page, baseURL, (target) => serveTemplate(target, '**'))
  await page.getByRole('combobox', { name: '切换栏目' }).click()
  await page.getByRole('option', { name: '教育背景' }).click()

  await expect(
    page.locator('.tiptap[contenteditable=true]').first(),
  ).toBeEditable()

  await expect(
    page.locator('[data-resume-page] [data-section="edu_background"]').first(),
  ).toBeVisible()

  const faces = await page.evaluate(async () => {
    await document.fonts.ready

    const rules = Array.from(document.styleSheets)
      .filter(
        (sheet) =>
          !sheet.href || new URL(sheet.href).origin === location.origin,
      )
      .flatMap((sheet) => Array.from(sheet.cssRules))
      .filter(
        (rule): rule is CSSFontFaceRule => rule.type === CSSRule.FONT_FACE_RULE,
      )
      .filter((rule) => rule.style.fontFamily.includes('Noto Sans SC Variable'))
      .map((rule) => rule.style.cssText)

    return { total: rules.length, unique: new Set(rules).size }
  })

  expect(
    stylesheets.filter((path) =>
      /\/(ibm-plex|lxgw-wenkai|noto-serif|zcool-xiaowei)-/.test(path),
    ),
  ).toEqual([])

  const bytes = await page.evaluate(() =>
    performance
      .getEntriesByType('resource')
      .filter(
        (entry) =>
          entry.name.includes('/canonical-paged-document-') &&
          entry.name.endsWith('.css'),
      )
      .map((entry) => (entry as PerformanceResourceTiming).decodedBodySize),
  )

  expect(bytes.length).toBeGreaterThan(0)
  expect(Math.max(...bytes)).toBeLessThan(10 * 1024)
  expect(faces.total).toBeGreaterThan(0)
  expect(faces.total).toBe(faces.unique)
})

test('本地编辑无需加载协作引擎，邀请地址仍校验文档 ID', async ({
  page,
  baseURL,
}) => {
  const scripts: string[] = []

  page.on('request', (request) => {
    if (request.resourceType() === 'script') scripts.push(request.url())
  })

  await createExample(page, baseURL, (target) => serveTemplate(target, '**'))

  expect(
    scripts.some((path) =>
      /\/(CollectionSynchronizer|slim|document-url)-/.test(path),
    ),
  ).toBe(false)

  await page.goto(
    '/resume/editor?resumeId=demo&collabSession=demo&docUrl=invalid',
  )

  await expect(page).toHaveURL(/\/resume$/)
  await expect(page.getByText('协作链接无效').first()).toBeVisible()

  // 合成的文档地址只用于校验格式。匿名访问到登录门禁为止。
  const invite =
    '/resume/editor?resumeId=demo&collabSession=demo&docUrl=automerge:3ZrEU5frYhb4jJLsQ2zpaLMJtgg3'

  await page.goto(invite)
  await expect(page).toHaveURL(/\/login\?redirect=/)
  expect(new URL(page.url()).searchParams.get('redirect')).toBe(invite)
})
