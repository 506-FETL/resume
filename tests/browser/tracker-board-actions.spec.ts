import { expect, test } from '@playwright/test'
import { openBoard } from './tracker-board-data'

test.beforeEach(async ({ page, baseURL }) => {
  await openBoard(page, baseURL)
})

test('列头新增带入当前阶段，两轮取消各自回焦，页头新增仍为已保存', async ({
  page,
}) => {
  const dialog = page.getByRole('dialog', { name: '新增职位' })
  const stage = dialog.getByRole('combobox', { name: /申请状态/ })
  const title = dialog.getByRole('combobox', { name: /职位名称/ })

  for (const label of ['筛选中', '已投递']) {
    const add = page.getByRole('button', { name: '在' + label + '新增职位' })

    await add.click()
    await expect(stage).toHaveText(label)
    await expect(title).toHaveValue('')
    await title.fill('不保存的职位')
    await title.press('Tab')
    await dialog.getByRole('button', { name: '取消' }).click()
    await expect(add).toBeFocused()
  }

  const primary = page.getByRole('button', { name: /^新增职位/ })

  await primary.press('Enter')
  await expect(stage).toHaveText('已保存')
  await expect(title).toHaveValue('')
  await page.keyboard.press('Escape')
  await expect(primary).toBeFocused()
})

test('鼠标菜单移动到录用与键盘删除均可取消，返回原卡且不写入或重读', async ({
  page,
}) => {
  const card = page.getByRole('listitem').filter({ hasText: '云杉' })
  const menu = card.getByRole('button', { name: /更多操作/ })
  const dialog = page.getByRole('alertdialog')
  const requests: string[] = []

  page.on('request', (request) => {
    const path = new URL(request.url()).pathname

    if (
      request.isNavigationRequest() ||
      path === '/rest/v1/company' ||
      (path.startsWith('/rest/v1/rpc/') && path.includes('tracker'))
    )
      requests.push(request.method() + ' ' + path)
  })

  await menu.click()
  await page.getByRole('menuitem', { name: '移动到' }).hover()
  await page.getByRole('menuitem', { name: '已录用' }).click()
  await expect(dialog).toContainText('确认移动到「已录用」')
  await expect(dialog.getByRole('button', { name: '取消' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(card).toBeFocused()

  await menu.press('Enter')
  await page.keyboard.press('End')
  await expect(page.getByRole('menuitem', { name: '删除' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(dialog).toContainText('云杉')
  await expect(dialog.getByRole('button', { name: '取消' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(menu).toBeFocused()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(requests).toEqual([])
})

test('悬停勾选后 Shift 连选同列，列头选择追加其他列，退出时取消勾选', async ({
  page,
}) => {
  const board = page.getByRole('region', { name: '职位看板' })
  const boxes = board.getByRole('checkbox')
  const selected = board.getByRole('checkbox', { checked: true })
  const applied = page.getByRole('button', { name: '已投递列操作' })

  await expect(boxes).toHaveCount(5)
  await expect(boxes.first()).toHaveCSS('opacity', '0')
  await board.getByText('云杉').hover()
  await expect(boxes.first()).toHaveCSS('opacity', '1')
  await boxes.first().click()
  await boxes.nth(2).click({ modifiers: ['Shift'] })
  await expect(selected).toHaveCount(3)
  await expect(boxes.nth(1)).toBeChecked()
  await expect(boxes.nth(3)).not.toBeChecked()
  await applied.click()
  await page.getByRole('menuitem', { name: '选择本列职位' }).click()
  await expect(applied).toBeFocused()
  await expect(selected).toHaveCount(4)
  await expect(boxes.last()).toBeChecked()
  await expect(boxes.nth(3)).not.toBeChecked()
  await page.getByRole('button', { name: '退出批量管理' }).first().click()
  await expect(selected).toHaveCount(0)
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('减少动效下键盘收起和展开普通列，焦点始终回到可见按钮', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 1190, height: 844 })

  const menu = page.getByRole('button', { name: '已保存列操作' })
  const reopen = page.getByRole('button', { name: '展开已保存，4 个职位' })
  const column = page.locator('[data-stage-column=saved]')

  await menu.press('Enter')
  await page.keyboard.press('End')
  await expect(page.getByRole('menuitem', { name: '收起此列' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(reopen).toBeFocused()
  await expect(reopen).toBeInViewport()
  await expect(column).toHaveCount(0)
  await reopen.press('Enter')
  await expect(menu).toBeFocused()
  await expect(column).toBeInViewport({ ratio: 0.98 })
  await expect(column.getByRole('listitem')).toHaveCount(4)
})
