import { test, expect } from '@playwright/test'
import { createExample } from '../../support/playwright/editor-example'
import { serveTemplate } from '../../support/playwright/template'

for (const [name, family, prefix] of [
  ['霞鹜文楷', 'LXGW WenKai', 'lxgw-wenkai'],
  ['IBM Plex Sans SC', 'IBM Plex Sans SC', 'ibm-plex-sans-sc'],
  ['站酷小薇体', 'ZCOOL XiaoWei', 'zcool-xiaowei'],
  ['思源宋体', 'Noto Serif SC Variable', 'noto-serif-sc'],
  ['思源黑体', 'Noto Sans SC Variable', 'noto-sans-sc'],
]) {
  test(
    name + ' 按需加载分片，打印与预览分页一致',
    async ({ page, baseURL, context, browserName }, testInfo) => {
      test.skip(browserName !== 'chromium', '通过 Chromium PDF 验证打印文本')
      test.setTimeout(90000)

      const base = process.env.RESUME_FONT_BASE_URL
      const requests = new Map<string, number>()
      const failures: string[] = []

      page.on('response', (response) => {
        const file = new URL(response.url()).pathname.split('/').at(-1)!

        if (file.startsWith(prefix) && file.endsWith('.woff2')) {
          if (!response.ok()) failures.push(file)

          requests.set(file, Number(response.headers()['content-length']))
        }
      })

      await page.addInitScript(() => {
        if (window === parent) return

        window.print = () => {
          const pages = document.querySelectorAll('[data-resume-page]')

          if (pages.length)
            parent.document.body.dataset.printCount = String(pages.length)
        }
      })

      await createExample(page, baseURL, async (target) => {
        await serveTemplate(target, '**')

        if (base)
          await target.route(base + '/**/*.woff2', (route) => route.continue())
      })

      const optionalFonts = () =>
        page.evaluate(() => {
          const names = new Set(
            Array.from(document.fonts, (face) =>
              face.family.replace(/["']/g, ''),
            ),
          )

          return [
            'IBM Plex Sans SC',
            'LXGW WenKai',
            'Noto Serif SC Variable',
            'ZCOOL XiaoWei',
          ].filter((name) => names.has(name))
        })

      expect(await optionalFonts()).toEqual([])

      const multiPage = prefix === 'lxgw-wenkai'

      if (multiPage || prefix === 'ibm-plex-sans-sc') {
        await page.getByRole('combobox', { name: '切换栏目' }).click()
        await page.getByRole('option', { name: '项目经验' }).click()

        await page
          .locator('.tiptap[contenteditable=true]')
          .first()
          .fill(
            '负责项目进度跟进和会议记录。\n'.repeat(multiPage ? 70 : 30) +
              '末页校验',
          )
      }

      await page.getByRole('tab', { name: '排版', exact: true }).click()
      await page.getByRole('combobox', { name: '字体样式' }).click()
      await page.getByRole('option', { name, exact: true }).click()

      const paper = page
        .locator('[data-resume-page] [data-resume-page-content]')
        .first()

      await expect(paper).toHaveCSS('font-family', new RegExp(family), {
        timeout: 30000,
      })

      await expect(paper).toContainText('示例用户')
      await page.evaluate(() => document.fonts.ready)

      await expect
        .poll(optionalFonts, { timeout: 15000 })
        .toEqual(
          prefix === 'noto-sans-sc'
            ? []
            : prefix === 'zcool-xiaowei'
              ? ['Noto Serif SC Variable', family]
              : [family],
        )

      if (multiPage)
        await expect(page.locator('[data-resume-page]').nth(1)).toBeVisible({
          timeout: 10000,
        })

      await page.getByRole('button', { name: '导出简历' }).click()
      await page.getByRole('button', { name: '导出 PDF' }).click()

      const count = await page.locator('[data-resume-page]').count()

      if (multiPage) expect(count).toBeGreaterThan(1)

      await expect(page.locator('body')).toHaveAttribute(
        'data-print-count',
        String(count),
        { timeout: 25000 },
      )

      const html = await page.evaluate(
        () =>
          Array.from(document.querySelectorAll('iframe')).find((f) =>
            f.contentDocument?.querySelector('[data-resume-page]'),
          )?.contentDocument?.documentElement.outerHTML,
      )

      expect(html).toBeTruthy()

      const copy = await context.newPage()

      // 将已通过应用签名校验的 iframe 原样交给浏览器的顶层 PDF 打印接口。
      await copy.route('**/print-copy', (route) =>
        route.fulfill({
          contentType: 'text/html; charset=utf-8',
          body: '<!doctype html>' + html,
        }),
      )

      await copy.goto('/print-copy')
      await copy.evaluate(() => document.fonts.ready)

      // CSS 指定了字体仍可能实际回退，直接核对打印副本里姓名使用的字形来源。
      const session = await context.newCDPSession(copy)

      await session.send('DOM.enable')
      await session.send('CSS.enable')

      await copy
        .getByText('示例用户', { exact: true })
        .first()
        .evaluate((element) => element.setAttribute('data-font-probe', ''))

      const { root } = await session.send('DOM.getDocument', { depth: 0 })

      const { nodeId } = await session.send('DOM.querySelector', {
        nodeId: root.nodeId,
        selector: '[data-font-probe]',
      })

      const { fonts } = await session.send('CSS.getPlatformFontsForNode', {
        nodeId,
      })

      expect(fonts.length).toBeGreaterThan(0)
      expect(fonts.every((font) => font.isCustomFont)).toBe(true)
      await session.detach()

      const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs')

      for (const printBackground of [false, true]) {
        const buffer = await copy.pdf({
          preferCSSPageSize: true,
          printBackground,
        })

        const task = getDocument({
          data: new Uint8Array(buffer),
          useSystemFonts: false,
        })

        try {
          const pdf = await task.promise

          expect(pdf.numPages).toBe(count)

          const content = await (await pdf.getPage(1)).getTextContent()

          const text = content.items
            .map((item) => ('str' in item ? item.str : ''))
            .join('')

          expect(text).toContain('示例用户')

          if (multiPage || prefix === 'ibm-plex-sans-sc') {
            const tail = await (await pdf.getPage(count)).getTextContent()

            expect(
              tail.items
                .map((item) => ('str' in item ? item.str : ''))
                .join(''),
            ).toContain('末页校验')
          }

          expect(text).not.toContain('\uFFFD')
        } finally {
          await task.destroy()
        }
      }

      await copy.close()
      expect(failures).toEqual([])
      expect(requests.size).toBeGreaterThan(0)
      expect(requests.size).toBeLessThan(50)

      // 思源宋体保留上游第 119 片，原包为 103532 字节。
      const maxBytes = prefix === 'noto-serif-sc' ? 103532 : 100 * 1024 - 1

      expect(Math.max(...requests.values())).toBeLessThanOrEqual(maxBytes)

      testInfo.annotations.push({
        type: '字体',
        description: JSON.stringify({
          name,
          count,
          files: requests.size,
          bytes: [...requests.values()].reduce((a, b) => a + b, 0),
        }),
      })
    },
  )
}
