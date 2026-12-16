import { expect, test } from '@playwright/test'

for (const width of [320, 390, 1440]) {
  test(
    '模板纸张和查看大图都在本页打开，退出后回到原入口 ' + width,
    async ({ page }) => {
      const images: string[] = []

      page.on('request', (request) => {
        if (request.url().endsWith('navy-sidebar-resume.webp'))
          images.push(request.resourceType())
      })

      await page.setViewportSize({ width, height: 844 })

      await page.emulateMedia({
        reducedMotion: width === 320 ? 'reduce' : 'no-preference',
      })

      await page.goto('/resume-templates/navy-sidebar')

      const before = page.url()
      const poster = page.locator('figure img')
      const zoom = page.getByRole('button', { name: '查看大图', exact: true })
      const dialog = page.getByRole('dialog', { name: /深蓝侧栏\s*大图/ })
      const close = dialog.getByRole('button', { name: '关闭大图' })

      // 先定位再聚焦，避免把按钮聚焦触发的平滑滚动计入大图的开关过程。
      await zoom.evaluate((button) =>
        button.scrollIntoView({ behavior: 'instant', block: 'center' }),
      )

      await zoom.focus()
      await expect(zoom).toBeInViewport({ ratio: 1 })

      const position = await page.evaluate(() => window.scrollY)

      await page.keyboard.press('Enter')
      await expect(dialog).toBeVisible()
      await expect(close).toBeFocused()
      await expect(page).toHaveURL(before)

      const image = dialog.locator('img')

      await expect(image).toHaveJSProperty('naturalWidth', 794)

      expect((await image.boundingBox())!.width).toBeGreaterThan(
        (await poster.boundingBox())!.width,
      )

      if (width < 794) {
        await dialog.getByRole('button', { name: '放大' }).click()
        await expect(image).toHaveCSS('width', '794px')
        await dialog.getByRole('button', { name: '适应宽度' }).click()
        expect((await image.boundingBox())!.width).toBeLessThanOrEqual(width)
      }
      if (width === 320)
        expect(await page.evaluate(() => document.getAnimations().length)).toBe(
          0,
        )

      await page.keyboard.press('Escape')
      await expect(zoom).toBeFocused()
      await expect(dialog).toBeHidden()
      expect(await page.evaluate(() => window.scrollY)).toBe(position)
      await poster.click()
      await expect(dialog).toBeVisible()
      await close.click()
      await expect(page.locator('.zoom')).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(dialog).toBeVisible()
      await page.mouse.click(4, 740)
      await expect(dialog).toBeHidden()
      await expect(page).toHaveURL(before)
      expect(images).toEqual(['image'])
    },
  )
}

test('模板大图在增强脚本被拦截时依旧可查看并原位关闭', async ({ page }) => {
  await page.route('**/*.js', (r) => r.abort())
  await page.goto('/resume-templates/default')
  await page.locator('figcaption button').click()

  const dialog = page.locator('.paper-viewer')

  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: '关闭大图' }).click()
  await expect(dialog).toBeHidden()
  await expect(page).toHaveURL(/\/resume-templates\/default$/)
})
