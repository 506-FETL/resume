import { expect, test, type Locator } from '../../support/playwright/test'
import { openBoard } from './tracker-board-data'
import { api } from './tracker-workspace-data'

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

async function expectDeleteWarning(dialog: Locator, target: string) {
  const warning =
    target + '及其投递记录、原件和历次更正文件将永久删除，无法恢复。'

  await expect(dialog.getByText(warning, { exact: true })).toBeVisible()
  await expect(dialog).toHaveAccessibleDescription(warning)
}

test('确认删除时核对原职位和投递版本，提交被拒后保留卡片', async ({ page }) => {
  const card = page.getByRole('listitem').filter({ hasText: '云杉' })
  const trigger = card.getByRole('button', { name: /更多操作/ })
  const jobId = await card.getAttribute('data-motion-drag-item')
  const dialog = page.getByRole('alertdialog')
  const writes: unknown[] = []

  await page.route(api + 'delete_confirmed_tracker_job', (route) => {
    writes.push(route.request().postDataJSON())

    return route.fulfill({
      status: 409,
      json: { message: 'job_deletion_conflict' },
    })
  })

  await trigger.click()
  await page.getByRole('menuitem', { name: '删除' }).click()
  await expectDeleteWarning(dialog, '「云杉 · 产品工程师」')
  expect(writes).toEqual([])
  await dialog.getByRole('button', { name: '删除' }).click()
  await expect(dialog.getByRole('alert')).toContainText('本次未删除')

  expect(writes).toEqual([
    {
      p_job_id: jobId,
      p_company: '云杉',
      p_position: '产品工程师',
      p_updated_at: expect.any(String),
      p_workflow_revision: 0,
      p_focused_at: null,
      p_submission_id: null,
      p_material_updated_at: null,
    },
  ])

  await dialog.getByRole('button', { name: '取消' }).click()
  await expect(trigger).toBeFocused()
  await expect(card).toBeVisible()
})

test('列表删除说明职位及投递文件的删除范围', async ({ page }) => {
  await page.getByLabel('切换到列表视图').click()

  const trigger = page.getByRole('button', {
    name: '更多操作：云杉 产品工程师',
  })

  const dialog = page.getByRole('alertdialog', { name: '确认删除职位？' })

  await trigger.click()
  await page.getByRole('menuitem', { name: '删除' }).click()
  await expectDeleteWarning(dialog, '「云杉 - 产品工程师」')
  await dialog.getByRole('button', { name: '取消' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(trigger).toBeVisible()
})

test('批量删除列出选中职位和投递文件的删除范围', async ({ page }) => {
  await page.getByRole('button', { name: '批量管理' }).click()
  await page.getByRole('checkbox', { name: /选择 云杉/ }).click()
  await page.getByRole('checkbox', { name: /选择 木棉/ }).click()

  const trigger = page.getByRole('button', { name: '更多批量操作' })
  const dialog = page.getByRole('alertdialog', { name: '确认删除选中的职位？' })

  await trigger.click()
  await page.getByRole('menuitem', { name: '删除选中' }).click()
  await expectDeleteWarning(dialog, '选中的 2 个职位')

  await expect(dialog.getByRole('listitem')).toHaveText([
    '云杉 · 产品工程师',
    '木棉 · 产品工程师',
  ])

  await dialog.getByRole('button', { name: '取消' }).click()
  await expect(trigger).toBeFocused()

  await expect(
    page.getByRole('checkbox', { name: /^选择 /, checked: true }),
  ).toHaveCount(2)
})

test('悬停勾选后 Shift 连选同列，列头选择追加其他列，退出时取消勾选', async ({
  page,
}) => {
  const board = page.getByRole('region', { name: '职位看板' })
  const boxes = board.getByRole('checkbox', { name: /^选择 / })

  const selected = board.getByRole('checkbox', {
    name: /^选择 /,
    checked: true,
  })

  const applied = page.getByRole('checkbox', { name: '全选已投递职位' })

  await expect(boxes).toHaveCount(5)
  await expect(boxes.first().locator('..')).toHaveCSS('opacity', '0')
  await board.getByText('云杉').hover()
  await expect(boxes.first().locator('..')).toHaveCSS('opacity', '1')
  await boxes.first().click()
  await boxes.nth(2).click({ modifiers: ['Shift'] })
  await expect(selected).toHaveCount(3)
  await expect(board.locator('[data-motion-drag-item]')).toHaveCount(0)

  await expect(
    page.getByRole('checkbox', { name: '全选已保存职位' }),
  ).toHaveAttribute('aria-checked', 'mixed')

  await expect(boxes.nth(1)).toBeChecked()
  await expect(boxes.nth(3)).not.toBeChecked()
  await applied.click()

  await expect(
    page.getByRole('checkbox', { name: '取消全选已投递职位' }),
  ).toBeChecked()

  await expect(selected).toHaveCount(4)
  await expect(boxes.last()).toBeChecked()
  await expect(boxes.nth(3)).not.toBeChecked()
  await page.getByRole('button', { name: '退出批量管理' }).first().click()
  await expect(selected).toHaveCount(0)
  await expect(board.locator('[data-motion-drag-item]')).toHaveCount(5)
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

test('筛选先预览数量，重开后重置阶段与地点，再按列排序', async ({ page }) => {
  const board = page.getByRole('region', { name: '职位看板' })
  const filter = page.getByRole('button', { name: /^筛选职位/ })
  const panel = page.getByRole('dialog', { name: '筛选职位' })

  await filter.click()
  await panel.getByRole('checkbox', { name: '已保存' }).click()
  await panel.getByRole('checkbox', { name: '测评中' }).click()
  await panel.getByRole('combobox', { name: '地点' }).click()
  await page.getByRole('option', { name: '杭州' }).click()
  await expect(board.getByRole('listitem')).toHaveCount(5)
  await panel.getByRole('button', { name: '查看 4 个职位' }).click()
  await expect(filter).toBeFocused()
  await expect(filter).toHaveAccessibleName('筛选职位，已应用 2 个条件')
  await expect(board.getByRole('listitem')).toHaveCount(4)
  await expect(page.getByRole('button', { name: /全部职位.*4/ })).toBeVisible()
  await filter.click()
  await panel.getByRole('button', { name: '重置' }).click()
  await panel.getByRole('button', { name: '查看 5 个职位' }).click()
  await expect(board.getByRole('listitem')).toHaveCount(5)

  const sort = page.getByRole('button', { name: /^列内排序/ })
  const firstCard = board.getByRole('listitem').first()

  await sort.click()
  await page.getByRole('menuitem', { name: '公司名称' }).click()
  await expect(sort).toBeFocused()
  await expect(firstCard).toContainText('红枫')
  await sort.click()
  await page.getByRole('menuitem', { name: '手动排序' }).click()
  await expect(firstCard).toContainText('云杉')
})

test('批量入口与列头菜单切换到多选后，键盘仍能全选、取消与退出', async ({
  page,
}) => {
  const toggle = page.getByRole('button', { name: '批量管理' })
  const close = page.getByRole('button', { name: '退出批量管理' })
  const all = page.getByRole('checkbox', { name: '全选所有页的职位' })
  const checked = page.getByRole('checkbox', { name: /^选择 /, checked: true })

  await toggle.press('Enter')
  await expect(all).toBeFocused()
  await page.keyboard.press('Space')
  await expect(checked).toHaveCount(5)
  await close.press('Enter')
  await expect(toggle).toBeFocused()
  await expect(checked).toHaveCount(0)
  await page.getByRole('button', { name: '已投递列操作' }).press('Enter')
  await page.getByRole('menuitem', { name: '选择本列职位' }).press('Enter')

  await expect(
    page.getByRole('checkbox', { name: '取消全选已投递职位' }),
  ).toBeFocused()

  await expect(checked).toHaveCount(1)
  await page.keyboard.press('Space')
  await expect(checked).toHaveCount(0)
  await close.press('Enter')
  await expect(toggle).toBeFocused()
})

test('列表快记不因搜索结果变空或恢复而丢失输入', async ({ page }) => {
  await page.getByLabel('切换到列表视图').click()
  await page.getByRole('button', { name: '快速新增职位' }).click()

  const quick = page.getByRole('dialog', { name: '新增职位' })
  const position = quick.getByRole('combobox', { name: /职位名称/ })
  const search = page.getByRole('searchbox', { name: '搜索职位' })

  await position.fill('开发测试')
  await position.press('Tab')
  await search.fill('没有这家企业')
  await expect(page.getByText('没有找到匹配的职位')).toBeVisible()
  await expect(position).toHaveValue('开发测试')
  await page.getByRole('button', { name: '清空搜索' }).click()
  await expect(page.getByRole('table', { name: '职位列表' })).toBeVisible()
  await expect(position).toHaveValue('开发测试')
  await quick.getByRole('button', { name: '取消' }).click()
  await expect(quick).toHaveCount(0)
})

test('看板快记打开时，搜索无结果仍保留原列和输入', async ({ page }) => {
  await page.getByRole('button', { name: '在已投递新增职位' }).click()

  const column = page.locator('[data-stage-column=applied]')
  const quick = column.getByRole('dialog', { name: '新增职位' })
  const position = quick.getByRole('combobox', { name: /职位名称/ })
  const search = page.getByRole('searchbox', { name: '搜索职位' })

  await position.fill('产品经理')
  await position.press('Tab')
  await search.fill('不存在的公司')
  await expect(column.getByRole('listitem')).toHaveCount(0)
  await expect(position).toHaveValue('产品经理')
  await page.getByRole('button', { name: '清空搜索' }).click()
  await expect(column.getByRole('listitem')).toHaveCount(1)
  await expect(position).toHaveValue('产品经理')
  await quick.getByRole('button', { name: '取消' }).click()
  await expect(quick).toHaveCount(0)
})

test('打开职位详情后看板工具同排，窄栏保留键盘可用的阶段导航', async ({
  page,
}) => {
  const workspace = page.getByRole('main', { name: '职位工作区' })
  const rail = (await workspace.boundingBox())!.x
  const tools = workspace.locator('.tracker-board-tools')

  const rows = () =>
    tools.locator('button:visible,input:visible').evaluateAll(
      (buttons) =>
        new Set(
          buttons.map((button) => {
            const { y, height } = button.getBoundingClientRect()

            return Math.round(y + height / 2)
          }),
        ).size,
    )

  await page.setViewportSize({ width: Math.round(rail) + 1270, height: 900 })
  await page.getByRole('button', { name: /查看 云杉/ }).click()
  await expect(page.getByRole('region', { name: '职位详情' })).toBeVisible()

  await expect
    .poll(async () => (await workspace.boundingBox())!.width)
    .toBeLessThan(805)

  await expect.poll(rows).toBe(1)

  await expect(tools.getByRole('button', { name: '批量管理' })).toContainText(
    '多选',
  )

  await expect(tools.getByRole('button', { name: /列内排序/ })).toContainText(
    '排序',
  )

  for (const [stage, icon] of [
    ['saved', 'bookmark'],
    ['applied', 'send'],
    ['assessment', 'clipboard-check'],
    ['screen', 'scan-search'],
    ['written', 'notebook-pen'],
    ['interview', 'messages-square'],
    ['offer', 'circle-check'],
  ]) {
    await expect(
      workspace.locator(
        `[data-stage-column=${stage}] > div:first-child > svg.lucide-${icon}`,
      ),
    ).toHaveCount(1)
  }

  await page.setViewportSize({ width: Math.round(rail) + 740, height: 900 })
  await expect.poll(rows).toBe(2)

  const stage = tools.getByRole('button', { name: '定位阶段' })

  await stage.press('Enter')
  await expect(page.getByRole('menuitem', { name: /^面试中/ })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(stage).toBeFocused()
})
