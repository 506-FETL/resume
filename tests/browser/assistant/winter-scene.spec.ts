import type { Page } from '@playwright/test'
import { test, expect } from '../../support/playwright/test'
import { setupNetwork } from '../../support/playwright/network'
import { signIn } from '../../support/playwright/auth'

const api = 'https://p0.invalid/rest/v1/'
const christmas = new Date('2026-12-24T12:00:00')

async function waitForAssistant(page: Page) {
  // 初始导航结束后仍需加载助手分包，挂载后才开始检查空对话和动画。
  await page.locator('[data-assistant-chat]').waitFor({ timeout: 20_000 })

  await expect(
    page.getByRole('heading', { name: '想改哪段经历？' }),
  ).toBeVisible()
}

async function openPage(page: Page, baseURL: string | undefined, date: Date) {
  await page.clock.setFixedTime(date)
  await signIn(page)
  await setupNetwork(page, baseURL)

  await page.route(api + 'ai_conversations?*', (route) =>
    route.fulfill({ json: [] }),
  )

  await page.goto('/assistant')
  await waitForAssistant(page)
}

function readSnow(page: Page) {
  return page
    .locator('[data-snowfall]')
    .evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
}

test('冬日动画可关闭，刷新后保留选择，重新打开后雪和宠物都回来', async ({
  page,
  baseURL,
}) => {
  await openPage(page, baseURL, christmas)

  const toggle = page.getByRole('button', { name: '冬日动画' })
  const snow = page.locator('[data-snowfall]')
  const companion = page.locator('[data-winter-companion]')

  await expect(toggle).toHaveAttribute('aria-pressed', 'true')
  await expect(companion).toBeVisible()

  const before = await readSnow(page)

  await expect.poll(() => readSnow(page)).not.toBe(before)

  // 宠物站在输入框上沿。
  const pet = (await companion.boundingBox())!
  const composer = (await page.locator('[data-composer]').boundingBox())!

  expect(Math.abs(pet.y + pet.height - composer.y)).toBeLessThanOrEqual(1)

  await toggle.click()
  await expect(snow).toHaveCount(0)
  await expect(companion).toHaveCount(0)

  await page.reload()
  await waitForAssistant(page)
  await expect(toggle).toHaveAttribute('aria-pressed', 'false')
  await expect(snow).toHaveCount(0)

  await toggle.click()
  await expect(snow).toBeVisible()
  await expect(companion).toBeVisible()
})

test('减少动效时雪景静止，宠物不播放动画', async ({ page, baseURL }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openPage(page, baseURL, christmas)

  const companion = page.locator('[data-winter-companion]')

  await expect(companion).toHaveAttribute('data-reduced-motion', 'true')

  expect(
    await companion.evaluate(
      (node) => node.getAnimations({ subtree: true }).length,
    ),
  ).toBe(0)

  const before = await readSnow(page)

  await page.waitForTimeout(600)
  expect(await readSnow(page)).toBe(before)
})

test('过了冬日时段不显示动画和开关', async ({ page, baseURL }) => {
  await openPage(page, baseURL, new Date('2027-01-06T12:00:00'))

  await expect(page.getByRole('button', { name: '切换主题' })).toBeVisible()
  await expect(page.getByRole('button', { name: '冬日动画' })).toHaveCount(0)
  await expect(page.locator('[data-snowfall]')).toHaveCount(0)
})
