import { readFile } from 'node:fs/promises'
import { expect, test } from '../../support/playwright/test'
import { createExample } from '../../support/playwright/editor-example'

test('从示例新建简历，姓名自动保存，刷新后读回表单、预览和 PDF 打印副本', async ({
  page,
  baseURL,
}) => {
  // 保留真实的字体、图片、布局签名和裁切验证，只替代操作系统打印窗口。
  await page.addInitScript(() => {
    if (window === parent) return

    window.print = () => {
      const paper = document.querySelector('[data-resume-page]')

      if (paper)
        parent.document.body.dataset.printedResume = paper.textContent ?? ''
    }
  })

  const name = await createExample(page, baseURL)

  await expect(page.getByRole('button', { name: /检查简历/ })).toHaveCount(0)
  await name.fill('林知秋')
  await expect(page.getByText('有未保存的更改')).toBeVisible()
  await expect(page.getByText(/已保存到本地/)).toBeVisible({ timeout: 10000 })
  await page.reload()

  const preview = page
    .getByRole('region', { name: '页面内容' })
    .getByText('林知秋', { exact: true })

  await expect(preview).toBeVisible({ timeout: 15000 })
  await page.getByRole('button', { name: '编辑简历', exact: true }).click()
  await expect(name).toHaveValue('林知秋')
  await page.getByRole('button', { name: '导出简历' }).click()
  await page.getByRole('button', { name: '导出 PDF' }).click()

  await expect(page.locator('body')).toHaveAttribute(
    'data-printed-resume',
    /林知秋/,
    { timeout: 15000 },
  )
})

test('窄屏栏目管理与预览逐层返回，导出前检查示例并下载已编辑的 Word 文件', async ({
  page,
  baseURL,
}) => {
  await page.setViewportSize({ width: 320, height: 680 })

  const name = await createExample(page, baseURL)

  const button = (name: string) =>
    page.getByRole('button', { name, exact: true })

  const select = page.getByRole('combobox', { name: '切换栏目' })

  await expect(select).toContainText('基本信息')
  await name.fill('陆青')
  await expect(page.getByText('有未保存的更改')).toBeVisible()
  await expect(page.getByText(/已保存到本地/)).toBeVisible({ timeout: 10000 })
  await select.click()
  await expect(page.getByRole('listbox')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(select).toBeFocused()

  const manage = button('管理栏目')

  await manage.click()

  const visible = page.getByRole('switch', { name: '求职意向栏目可见' })
  const original = await visible.getAttribute('aria-checked')

  await visible.click()
  await button('取消').click()
  await expect(manage).toBeFocused()
  await manage.click()
  await expect(visible).toHaveAttribute('aria-checked', original!)
  await button('拖动 求职意向').press('ArrowDown')
  await visible.click()
  await button('确认').click()
  await expect(manage).toBeFocused()
  await button('预览').click()
  await expect(button('返回编辑')).toBeFocused()

  const toolbar = page.getByRole('group', { name: '简历工具栏' })

  const rects = await toolbar
    .getByRole('button')
    .evaluateAll((buttons) =>
      buttons.map((button) => button.getBoundingClientRect().toJSON()),
    )

  expect(new Set(rects.map((rect) => rect.y)).size).toBe(1)

  expect(
    rects.every((rect) => rect.left >= 0 && rect.right <= 320),
  ).toBeTruthy()

  await button('排版设置').click()
  await page.getByRole('tab', { name: '字体设置' }).click()
  await expect(page.getByText('字体样式')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(button('排版设置')).toBeFocused()

  const start = button('导出简历')

  await start.click()
  await expect(button('导出 PDF')).toBeEnabled({ timeout: 15000 })
  await expect(page.getByText(/还有 .* 处示例内容/)).toBeVisible()
  await expect(page.getByText(/错误 0|Word 可能替换/)).toHaveCount(0)
  await page.getByRole('tab', { name: 'Word' }).click()
  await expect(page.getByText(/Word 可能替换/)).toBeVisible()

  const download = page.waitForEvent('download')

  await button('导出 Word').click()

  const word = await download

  expect(word.suggestedFilename()).toBe('陆青-简历.doc')
  expect(await readFile(await word.path(), 'utf8')).toContain('陆青')
  await expect(start).toBeFocused()
  await start.click()
  await expect(button('导出 PDF')).toBeEnabled()
  await button('逐项查看').click()
  await button('前往修改').click()

  await expect(
    page.getByRole('textbox', { name: '电话', exact: true }),
  ).toBeFocused()
})

test.describe('手机 PDF 导出', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  })

  test('系统在 print 返回后仍能读取简历，重新导出使用更新后的正文', async ({
    page,
    baseURL,
  }) => {
    await page.addInitScript(() => {
      if (window === parent) return

      // 只标记打印请求。系统稍后才读取正文，在 print 内抓取文字会漏掉副本过早销毁的问题。
      window.print = () => {
        window.frameElement?.setAttribute('data-test-print', '')

        const state = parent.document.body.dataset

        state.printCount = String(Number(state.printCount ?? 0) + 1)
      }
    })

    const name = await createExample(page, baseURL)

    const button = (name: string) =>
      page.getByRole('button', { name, exact: true })

    const frame = page.locator('iframe[data-test-print]')

    for (const [index, value] of ['林知秋', '宋清河'].entries()) {
      await name.fill(value)
      await button('预览').click()
      await expect(button('返回编辑')).toBeVisible()
      await button('导出简历').click()
      await button('导出 PDF').click()

      await expect(page.locator('body')).toHaveAttribute(
        'data-print-count',
        String(index + 1),
        { timeout: 15000 },
      )

      const paper = frame.contentFrame().locator('[data-resume-page]').first()

      await expect(paper).toContainText(value)
      await button('返回编辑').click()
      await expect(frame).toHaveCount(0)
    }
  })
})

test('没有简历的编辑器入口提供返回路径，不显示无效编辑操作', async ({
  page,
}) => {
  await page.goto('/resume/editor')

  await expect(
    page.getByRole('link', { name: '返回我的简历' }),
  ).toHaveAttribute('href', '/resume')

  await expect(page.getByRole('link', { name: '浏览模板' })).toHaveAttribute(
    'href',
    '/template',
  )

  await expect(page.getByRole('group', { name: '简历工具栏' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '编辑简历' })).toHaveCount(0)
})

test('检查高亮可切换和清除，减少动效时直接定位，编辑器不加载 GSAP', async ({
  page,
  baseURL,
}) => {
  const requests: string[] = []

  page.on('request', (request) => {
    const path = new URL(request.url()).pathname

    if (/\/(@gsap_|gsap[._/])/.test(path)) requests.push(path)
  })

  await page.setViewportSize({ width: 1440, height: 880 })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await createExample(page, baseURL)
  await page.getByRole('tab', { name: /检查/ }).click()

  const items = page
    .locator('[data-resume-check-workspace]:visible button')
    .filter({ hasText: /与示例相同/ })

  const outline = page.locator('[data-resume-check-highlight]')
  const count = () => page.evaluate(() => CSS.highlights.size)

  await items.first().click()
  await expect(outline).toBeVisible()

  await expect(outline.locator('rect').first()).toHaveCSS(
    'animation-name',
    'check-draw',
  )

  await expect.poll(count).toBe(1)

  const first = await outline.evaluateHandle((element) => element)

  await items.nth(1).click()
  await expect.poll(() => first.evaluate((el) => el.isConnected)).toBe(false)
  await first.dispose()
  await expect(outline).toBeVisible()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await items.last().click()

  await expect(outline.locator('rect').first()).toHaveCSS(
    'animation-name',
    'none',
  )

  await expect.poll(count).toBe(1)
  await page.getByRole('tab', { name: '编辑' }).click()
  await expect(outline).toHaveCount(0)
  await expect.poll(count).toBe(0)
  expect(requests).toEqual([])
})
