import { expect, test } from '../../support/playwright/test'
import { gallery, image, pixel } from './template-gallery'

test('模板目录选版不打开弹窗，方向键定位，预览退出恢复焦点', async ({
  page,
  baseURL,
}) => {
  await page.setViewportSize({ width: 1440, height: 830 })

  const { details } = await gallery(page, baseURL)

  await page.goto('/template')

  const list = page.getByRole('region', { name: '模板列表' })
  const stage = page.getByRole('region', { name: '模板首页' })
  const cards = list.locator('[data-template-preview-trigger]')

  await expect(stage.getByRole('heading')).toHaveText('验收模板')
  await cards.nth(1).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(stage.getByRole('heading')).toHaveText('纸样 1')
  await page.keyboard.press('ArrowRight')
  await expect(cards.nth(2)).toBeFocused()
  await expect(cards.nth(2)).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('ArrowDown')
  await expect(cards.nth(5)).toBeFocused()
  await stage.getByRole('button', { name: '上一套模板' }).click()
  await expect(stage.getByRole('heading')).toHaveText('纸样 4')
  await expect(cards.nth(4)).toHaveAttribute('aria-pressed', 'true')
  await cards.nth(11).scrollIntoViewIfNeeded()
  await expect(cards).toHaveCount(18)
  await cards.nth(4).press('End')
  await expect(cards.last()).toBeFocused()
  await expect(cards.last()).toBeInViewport()
  await page.keyboard.press('ArrowRight')
  await expect(cards.last()).toBeFocused()
  await page.keyboard.press('Home')
  await expect(cards.first()).toBeFocused()
  await expect(cards.first()).toBeInViewport()
  expect(details).toEqual([])
  await page.keyboard.press('Enter')

  const dialog = page.getByRole('dialog')

  await expect(dialog).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(cards.first()).toBeFocused()

  const open = stage.getByRole('button', { name: '完整预览' })

  await open.click()
  await expect(dialog).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(open).toBeFocused()
})

test('模板目录追加时保留焦点，按右方向键跨页选中下一张', async ({
  page,
  baseURL,
}) => {
  await page.setViewportSize({ width: 1440, height: 850 })

  // 视口可能在首次渲染时就触发预加载，等 End 定位后再返回第二页。
  let release!: () => void

  const nextPage = new Promise<void>((resolve) => {
    release = resolve
  })

  const { offsets } = await gallery(page, baseURL, nextPage)

  await page.goto('/template')

  const list = page.getByRole('region', { name: '模板列表' })
  const cards = list.locator('[data-template-preview-trigger]')

  await expect(page.getByRole('region', { name: '模板首页' })).toBeVisible()
  await expect(cards).toHaveCount(12)
  await cards.first().press('End')
  await expect(cards.nth(11)).toBeFocused()
  await expect(cards.nth(11)).toBeInViewport()
  await expect(cards.nth(11)).toHaveAttribute('aria-pressed', 'true')
  release()
  await expect(cards).toHaveCount(18)
  expect(offsets).toEqual([0, 12])
  await expect(cards.nth(11)).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(cards.nth(12)).toBeFocused()
  await expect(cards.nth(12)).toHaveAttribute('aria-pressed', 'true')
})

test('模板按前后顺序切换，连续换版可打断，减少动效时直接显示', async ({
  page,
  baseURL,
}) => {
  await gallery(page, baseURL)
  await page.setViewportSize({ width: 1440, height: 830 })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/template')

  const stage = page.getByRole('region', { name: '模板首页' })
  const sheet = stage.locator('.template-desk-paper')
  const paper = stage.getByRole('img')

  await expect(paper).toBeVisible()

  async function switchPaper(name: string) {
    return stage.getByRole('button', { name }).evaluate(async (button) => {
      const desk = button.closest('section')!

      if (!(button instanceof HTMLButtonElement))
        throw new Error('未找到切换按钮')

      button.click()
      await new Promise(requestAnimationFrame)

      const current = desk.querySelector(
        '.template-desk-paper:not([aria-hidden])',
      )!

      const transform = getComputedStyle(current).transform

      return transform === 'none' ? 0 : new DOMMatrix(transform).m41
    })
  }

  expect(await switchPaper('下一套模板')).toBeGreaterThan(0)
  await expect(paper).toHaveAttribute('alt', '纸样 1首页')
  await expect(sheet).toHaveCount(1)
  expect(await switchPaper('上一套模板')).toBeLessThan(0)
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowLeft')
  await expect(paper).toHaveAttribute('alt', '纸样 1首页')
  await expect(sheet).toHaveCount(1)
  await expect(sheet).toHaveCSS('opacity', '1')

  await page.keyboard.down('ArrowRight')
  await page.keyboard.down('ArrowRight')
  await page.keyboard.up('ArrowRight')
  await expect(paper).toHaveAttribute('alt', '纸样 3首页')
  await expect(sheet).toHaveCount(1)
  expect(await switchPaper('上一套模板')).toBeLessThan(0)

  await page.emulateMedia({ reducedMotion: 'reduce' })
  expect(await switchPaper('下一套模板')).toBe(0)
  await expect(sheet).toHaveCount(1)
  await expect(paper).toHaveAttribute('alt', '纸样 3首页')
})

test('模板按原位置移动到筛选后的格子，书签跟随纸张', async ({
  page,
  baseURL,
}) => {
  const { rows } = await gallery(page, baseURL)

  rows.splice(10)
  await page.setViewportSize({ width: 1440, height: 830 })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/template')

  const cards = page
    .getByRole('region', { name: '模板列表' })
    .locator('article')

  const kept = cards.filter({ hasText: '纸样 3' })

  await expect(cards).toHaveCount(10)
  await expect(page.getByRole('region', { name: '模板首页' })).toBeVisible()

  const first = (await cards.first().boundingBox())!.y
  const last = (await kept.boundingBox())!.y

  expect(last).toBeGreaterThan(first)

  async function move(name: string) {
    return page
      .getByRole('button', { name, exact: true })
      .evaluate(async (button) => {
        const card = document
          .querySelector('[data-template-preview-trigger="paper-3"]')!
          .closest('article')!

        if (!(button instanceof HTMLButtonElement))
          throw new Error('未找到风格按钮')

        button.click()

        const frames = []

        for (let i = 0; i < 8; i++) {
          await new Promise(requestAnimationFrame)

          const y = card.getBoundingClientRect().y
          const marker = card.querySelector('.template-frame > span')

          frames.push({
            y,
            opacity: getComputedStyle(card).opacity,
            offset: marker ? marker.getBoundingClientRect().y - y : 0,
          })
        }

        return frames
      })
  }

  const forward = await move('创意')

  expect(forward.some(({ y }) => y > first + 1 && y < last - 1)).toBe(true)

  expect(
    forward.every(
      ({ opacity, offset }) => opacity === '1' && Math.abs(offset) < 1,
    ),
  ).toBe(true)

  await expect
    .poll(async () => (await kept.boundingBox())!.y)
    .toBeCloseTo(first, 0)

  const back = await move('全部')

  expect(back.some(({ y }) => y > first + 1 && y < last - 1)).toBe(true)

  await expect
    .poll(async () => (await kept.boundingBox())!.y)
    .toBeCloseTo(last, 0)

  await page.emulateMedia({ reducedMotion: 'reduce' })

  expect((await move('创意')).every(({ y }) => Math.abs(y - first) < 1)).toBe(
    true,
  )

  await page.emulateMedia({ reducedMotion: 'no-preference' })

  const distance = await page
    .getByRole('button', { name: '简约', exact: true })
    .evaluate(async (button) => {
      if (!(button instanceof HTMLButtonElement))
        throw new Error('未找到风格按钮')

      button.click()
      await new Promise(requestAnimationFrame)

      const grid = document.querySelector('.template-grid')!

      return new DOMMatrix(getComputedStyle(grid).transform).m42
    })

  expect(distance).toBeGreaterThan(0)
  await expect(cards).toHaveCount(9)
})

test('模板高清预览失败时保留对应缩略图，原地重试后恢复高清图', async ({
  page,
  baseURL,
}) => {
  await page.setViewportSize({ width: 1440, height: 830 })

  const { rows } = await gallery(page, baseURL)
  const hash = 'a'.repeat(64)

  rows[0].default_asset = { ...image, hash }

  await page.route('**/resume-template-previews/' + hash + '*', (route) =>
    route.request().url().includes('?retry=')
      ? route.fulfill({ contentType: 'image/png', body: pixel })
      : route.fulfill({ status: 503 }),
  )

  await page.goto('/template')

  const stage = page.getByRole('region', { name: '模板首页' })
  const alert = stage.getByRole('alert')
  const paper = stage.getByRole('img')

  await expect(alert).toContainText('高清预览加载失败')
  await expect(paper).toHaveAttribute('src', new RegExp(image.hash))
  await alert.getByRole('button', { name: '重试' }).click()
  await expect(paper).toHaveAttribute('src', new RegExp(hash))
  await expect(alert).toHaveCount(0)
  await stage.getByRole('button', { name: '下一套模板' }).click()
  await expect(paper).toHaveAttribute('src', new RegExp(image.hash))
  await expect(paper).toHaveAttribute('alt', '纸样 1首页')
})

test('模板筛选保留命中项，失败可重试，空结果可恢复', async ({
  page,
  baseURL,
}) => {
  await page.setViewportSize({ width: 1366, height: 760 })

  const fixture = await gallery(page, baseURL)

  await page.goto('/template')

  const stage = page.getByRole('region', { name: '模板首页' })
  const list = page.getByRole('region', { name: '模板列表' })
  const cards = list.locator('[data-template-preview-trigger]')

  await cards.nth(3).click()
  fixture.fail(true)
  await page.getByRole('button', { name: '创意', exact: true }).click()
  await expect(page.getByText(/筛选结果加载失败/)).toBeVisible()
  await expect(stage.getByRole('heading')).toHaveText('纸样 3')
  fixture.fail(false)
  await page.getByRole('button', { name: '重试', exact: true }).click()
  await expect(cards).toHaveCount(1)
  await expect(stage.getByRole('heading')).toHaveText('纸样 3')
  await page.getByRole('combobox', { name: '排版布局' }).click()
  await page.getByRole('option', { name: '单栏', exact: true }).click()
  await expect(page.getByText('没有符合筛选条件的模板')).toBeVisible()
  await expect(stage).not.toBeVisible()
  await page.getByRole('button', { name: '清除筛选' }).click()
  await expect(cards).toHaveCount(12)
  await expect(stage).toBeVisible()
  await page.getByRole('button', { name: '简约', exact: true }).click()
  await page.getByRole('combobox', { name: '排版布局' }).click()
  await page.getByRole('option', { name: '单栏', exact: true }).click()
  await expect(cards).toHaveCount(9)
  await page.getByRole('button', { name: '重置筛选' }).click()
  await expect(cards).toHaveCount(12)

  await expect(
    page.getByRole('button', { name: '全部', exact: true }),
  ).toBeFocused()
})

test('模板筛选加载完成后目录位置稳定', async ({ page, baseURL }) => {
  await gallery(page, baseURL)

  let resume: () => void

  const pending = new Promise<void>((resolve) => {
    resume = resolve
  })

  await page.route('**/rpc/official_resume_template_facets*', async (route) => {
    await pending
    await route.fallback()
  })

  await page.setViewportSize({ width: 1024, height: 768 })
  await page.goto('/template')

  const list = page.getByRole('region', { name: '模板列表' })
  const first = list.locator('[data-template-preview-trigger]').first()

  await expect(first).toBeVisible()

  const start = await first.boundingBox()

  resume!()
  await expect(page.getByRole('combobox', { name: '排版布局' })).toBeVisible()
  expect((await first.boundingBox())!.y).toBe(start!.y)
})

test('窄屏模板目录单击直达预览，长名称不挤出窗口', async ({
  page,
  baseURL,
}) => {
  const { rows } = await gallery(page, baseURL)

  rows[1].name = '特别长的模板名称'.repeat(8)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' })
  await page.goto('/template')

  const cards = page.locator('[data-template-preview-trigger]')

  await expect(cards.first()).toBeVisible()
  await expect(page.getByRole('region', { name: '模板首页' })).not.toBeVisible()

  const first = await cards.first().boundingBox()
  const second = await cards.nth(1).boundingBox()

  expect(first!.y).toBe(second!.y)
  await cards.first().click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.getByRole('button', { name: '关闭预览' }).click()
  await expect(cards.first()).toBeFocused()

  for (const width of [320, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 800 })

    await expect
      .poll(() => page.evaluate(() => document.body.scrollWidth))
      .toBeLessThanOrEqual(width)
  }
})
