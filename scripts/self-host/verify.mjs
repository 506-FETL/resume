/* global window, parent, document */
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { chromium, expect } from '@playwright/test'
import { loadEnv, preview } from 'vite'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { releases } from './releases.ts'

const env = loadEnv('production', process.cwd())
const project = new URL(env.VITE_SUPABASE_URL)

assert.ok(
  ['localhost', '127.0.0.1'].includes(project.hostname),
  '只在本机 Supabase 上运行验收',
)

const baseURL = 'http://127.0.0.1:4291'

const server = await preview({
  preview: { port: 4291, host: '127.0.0.1', strictPort: true },
})

const browser = await chromium.launch()
const external = new Set()
const failures = []

try {
  for (const { metadata, definition } of releases) {
    const context = await browser.newContext({
      baseURL,
      serviceWorkers: 'block',
    })

    await context.route('**/*', (route) => {
      const url = new URL(route.request().url())

      if (
        !['http:', 'https:'].includes(url.protocol) ||
        [baseURL, project.origin].includes(url.origin)
      )
        return route.continue()

      external.add(url.origin)

      return route.abort()
    })

    const page = await context.newPage()

    page.setDefaultTimeout(18000)
    page.on('pageerror', (error) => failures.push(error.name))

    await page.addInitScript(() => {
      if (window === parent) return

      window.print = () => {
        const root = document.documentElement.cloneNode(true)

        root.querySelectorAll('style').forEach((node, i) => {
          const sheet = document.querySelectorAll('style')[i].sheet

          if (sheet)
            node.textContent = Array.from(
              sheet.cssRules,
              (r) => r.cssText,
            ).join('\n')
        })

        root
          .querySelector('head')
          .insertAdjacentHTML(
            'afterbegin',
            '<base href="' + parent.location.origin + '/">',
          )

        parent.printSource = root.outerHTML
      }
    })

    const button = (name) => page.getByRole('button', { name, exact: true })

    await page.goto('/resume')
    await button('创建简历').click()

    const dialog = page.getByRole('dialog')

    await dialog.getByRole('button', { name: /新建空白简历/ }).click()
    await button('选择' + metadata.name).click()
    await button('下一步').click()
    await dialog.getByRole('textbox', { name: '简历名称' }).fill('本机验证')
    await dialog.getByRole('button', { name: '创建简历', exact: true }).click()

    const input = page.getByRole('textbox', { name: /姓名/ })
    const marker = '独立部署' + definition.templateId

    await expect(input).toBeVisible()

    const company = '青山科技'
    const position = '前端工程师'
    const expected = [marker, company, position]
    const sections = page.getByRole('combobox', { name: '切换栏目' })

    await sections.click()
    await page.getByRole('option', { name: '工作经历' }).click()
    await button('添加工作经历').click()
    await page.getByRole('textbox', { name: '公司名称' }).fill(company)

    await page
      .getByRole('textbox', { name: '职位', exact: true })
      .fill(position)

    await sections.click()
    await page.getByRole('option', { name: '基本信息' }).click()
    await expect(input).toBeVisible()
    await context.setOffline(true)
    await input.fill(marker)
    await expect(page.getByText('有未保存的更改')).toBeVisible()

    await expect(
      page
        .getByRole('status')
        .locator(':scope > :not([inert])')
        .filter({ hasText: '已保存到本地' }),
    ).toBeVisible({ timeout: 12000 })

    await context.setOffline(false)
    await page.reload()

    await expect(
      page
        .getByRole('region', { name: '页面内容' })
        .getByText(marker, { exact: true }),
    ).toBeVisible({ timeout: 18000 })

    await button('编辑简历').click()
    await expect(input).toHaveValue(marker)
    await button('导出简历').click()
    await page.getByRole('tab', { name: 'Word' }).click()

    const download = page.waitForEvent('download')

    await button('导出 Word').click()

    const word = await download

    assert.equal(word.suggestedFilename(), marker + '-简历.doc')
    mkdirSync('tests/.cache/self-host', { recursive: true })

    const file = 'tests/.cache/self-host/' + definition.templateId + '.doc'

    await word.saveAs(file)

    const html = readFileSync(file, 'utf8')

    const body = await page.evaluate(
      (source) =>
        new window.DOMParser().parseFromString(source, 'text/html').body
          .textContent,
      html,
    )

    for (const value of expected)
      assert.ok(body.includes(value), 'Word 缺少重开后的内容 ' + value)

    await button('导出简历').click()
    await button('导出 PDF').click()
    await page.waitForFunction(() => Boolean(window.printSource))

    const print = await context.newPage()
    const printSource = await page.evaluate(() => window.printSource)

    await print.route(baseURL + '/print-copy', (route) =>
      route.fulfill({
        contentType: 'text/html; charset=utf-8',
        body: '<!doctype html>' + printSource,
      }),
    )

    await print.goto(baseURL + '/print-copy')
    await print.emulateMedia({ media: 'print' })
    await print.evaluate(() => document.fonts.ready)

    const cdp = await context.newCDPSession(print)

    for (const printBackground of [false, true]) {
      const { data } = await cdp.send('Page.printToPDF', {
        printBackground,
        preferCSSPageSize: true,
      })

      const bytes = Buffer.from(data, 'base64')

      const task = getDocument({
        data: new Uint8Array(bytes),
        useSystemFonts: true,
      })

      const pdf = await task.promise

      assert.equal(pdf.numPages, 1)

      const first = await pdf.getPage(1)

      const text = (await first.getTextContent()).items
        .map((item) => item.str)
        .join('')
        .replaceAll(/\s/g, '')

      for (const value of expected)
        assert.ok(text.includes(value), 'PDF 缺少重开后的内容 ' + value)

      await task.destroy()

      writeFileSync(
        'tests/.cache/self-host/' +
          definition.templateId +
          '-' +
          printBackground +
          '.pdf',
        bytes,
      )
    }

    await context.close()

    process.stdout.write(
      metadata.name + ' 已通过创建、保存、刷新、Word 与 PDF 导出及正文核对。\n',
    )
  }

  assert.deepEqual([...external], [], '发现外部服务请求')
  assert.deepEqual(failures, [], '页面出现异常')
} finally {
  await browser.close()
  await server.close()
}
