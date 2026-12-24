import { expect, type Page } from '@playwright/test'

export async function exercisePeers(
  owner: Page,
  guest: Page,
  baseURL: string,
  bytes: number[],
) {
  const pages = [owner, guest]

  async function open(page: Page, initial: number[]) {
    await page.goto(baseURL + '/tests/browser/fixtures/peers/peer.html')
    await page.waitForFunction(() => !!window.peer)
    await page.evaluate((data) => window.peer.open(data), initial)
    await expect(page.getByRole('textbox').first()).toBeVisible()
  }

  async function exchange() {
    const [a, b] = await Promise.all(
      pages.map((page) => page.evaluate(() => window.peer.save())),
    )

    await Promise.all([
      owner.evaluate((data) => window.peer.merge(data), b),
      guest.evaluate((data) => window.peer.merge(data), a),
    ])

    await expect
      .poll(() => owner.evaluate(() => window.peer.heads()))
      .toEqual(await guest.evaluate(() => window.peer.heads()))
  }

  const first = (page: Page) => page.getByRole('textbox', { name: '青山公司' })

  const second = (page: Page) =>
    page.getByRole('textbox', { name: '海风研究院' })

  await Promise.all(pages.map((page) => open(page, bytes)))
  await guest.context().setOffline(true)
  await owner.getByRole('button', { name: '交换顺序' }).click()
  await guest.getByRole('textbox', { name: '青山公司' }).fill('前端架构师')
  await guest.context().setOffline(false)
  await exchange()

  for (const page of pages) {
    await expect(page.getByRole('textbox').first()).toHaveAccessibleName(
      '海风研究院',
    )

    await expect(first(page)).toHaveValue('前端架构师')
    await expect(second(page)).toHaveValue('工程师')
  }

  const merged = await owner.evaluate(() => window.peer.save())

  await Promise.all(pages.map((page) => open(page, merged)))
  await guest.getByRole('button', { name: '删除首项' }).click()
  await first(owner).fill('负责人')
  await exchange()

  for (const page of pages) {
    await expect(second(page)).toHaveCount(0)
    await expect(first(page)).toHaveValue('负责人')
  }

  return merged
}
