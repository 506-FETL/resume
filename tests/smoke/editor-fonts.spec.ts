import { expect, test } from '@playwright/test'
import { createExample } from '../browser/editor-example'
import { serveTemplate } from '../browser/template'

test('生产包的简历预览和富文本共用一套中文字体声明', async ({
  page,
  baseURL,
}) => {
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

  expect(faces.total).toBeGreaterThan(0)
  expect(faces.total).toBe(faces.unique)
})
