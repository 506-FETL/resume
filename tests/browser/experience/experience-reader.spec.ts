import { expect, test, type Page } from '../../support/playwright/test'
import {
  openArchive,
  sourceId,
  sourceRevision,
  versionId,
} from './experience-fixtures'

const number = (page: Page) => page.getByRole('textbox', { name: '当前页' })
const viewport = (page: Page) => page.getByRole('region', { name: '原件预览' })

async function end(page: Page) {
  await viewport(page).focus()
  await page.keyboard.press('End')
}

for (const width of [1440, 390, 320]) {
  test('职业档案上传与草稿 ' + width, async ({ page, baseURL }) => {
    await page.setViewportSize({ width, height: 860 })

    const { requests } = await openArchive(page, baseURL)
    const trigger = page.locator('[data-experience-upload]')

    await trigger.click()

    const dialog = page.getByRole('dialog')
    const save = dialog.getByRole('button', { name: '保存', exact: true })

    await expect(save).toBeDisabled()

    const files = dialog.locator('input[type=file]')

    await expect(dialog.getByRole('button', { name: '选择文件' })).toBeVisible()

    await files.setInputFiles(
      Array.from({ length: 10 }, (_, i) => ({
        name: '工作记录' + i + '.docx',
        mimeType: 'application/octet-stream',
        buffer: Buffer.from('test'),
      })),
    )

    await expect(dialog.getByText('共 10 份')).toBeVisible()
    await expect(save).toBeInViewport()
    await dialog.getByRole('button', { name: '移除工作记录0.docx' }).click()
    await dialog.getByRole('tab', { name: '粘贴文字' }).click()
    await dialog.getByLabel('资料内容').fill('这是文字草稿')
    await dialog.getByRole('tab', { name: '上传文件' }).click()
    await expect(dialog.getByText('共 9 份')).toBeVisible()
    await dialog.getByRole('tab', { name: '粘贴文字' }).click()
    await expect(dialog.getByLabel('资料内容')).toHaveValue('这是文字草稿')
    expect(requests).toEqual([])
    await dialog.getByRole('button', { name: '取消' }).click()
    await expect(dialog).toHaveCount(0)
    await expect(trigger).toBeFocused()
    await trigger.click()
    await expect(save).toBeEnabled()
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
  })

  test('DOCX 连续查看与缩放 ' + width, async ({ page, baseURL }) => {
    await page.setViewportSize({ width, height: 860 })

    const { item, name } = await openArchive(page, baseURL)

    await item.click()

    const iframe = page.locator('iframe[title="' + name + ' 原件预览"]')
    const sections = iframe.contentFrame().locator('section.docx')

    await expect(sections).toHaveCount(3)
    await expect(sections.last()).toBeVisible()
    await expect(number(page)).toHaveValue('1')
    await expect(iframe).toHaveAttribute('sandbox', 'allow-same-origin')

    await expect(page.getByRole('button', { name: '下一页文档' })).toHaveCount(
      0,
    )

    await expect
      .poll(() =>
        viewport(page).evaluate((node) => node.scrollWidth - node.clientWidth),
      )
      .toBeLessThanOrEqual(1)

    if (width === 1440) {
      const rect = await viewport(page).boundingBox()

      await page.mouse.move(rect!.x + rect!.width / 2, rect!.y + 100)
      await page.mouse.wheel(0, 1100)
      await expect(number(page)).toHaveValue('2')
    }

    await end(page)
    await expect(number(page)).toHaveValue('3')
    await page.getByRole('button', { name: '放大文档' }).click()

    await expect
      .poll(() => viewport(page).evaluate((el) => el.scrollLeft))
      .toBe(0)

    await expect(page.locator('output')).toHaveText(/%$/)
    await expect(number(page)).toHaveValue('3')
    await page.getByRole('button', { name: '适应宽度' }).click()
    await number(page).fill('2')
    await number(page).press('Enter')
    await expect(number(page)).toHaveValue('2')
    await page.getByRole('heading', { name }).getByRole('button').click()
    await expect(page.getByText('当前版本')).toBeVisible()
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: '返回资料库' }).click()
    await expect(item).toBeFocused()
  })
}

test('PDF 仅绘制阅读窗口附近的纸页，滚动到末页后释放首页', async ({
  page,
  baseURL,
}) => {
  const { item } = await openArchive(page, baseURL, 'pdf')

  await item.click()

  await expect(
    page.getByRole('img', { name: '原件第 1 页', exact: true }),
  ).toBeVisible()

  await expect(page.locator('[data-reader-page]')).toHaveCount(12)
  await expect(page.locator('[data-reader-page] canvas')).toHaveCount(1)
  await end(page)
  await expect(page.getByRole('img', { name: '原件第 12 页' })).toBeVisible()
  await expect(number(page)).toHaveValue('12')
  await expect(page.locator('[data-reader-page="1"] canvas')).toHaveCount(0)
  await page.getByRole('button', { name: '返回资料库' }).click()
  await item.click()

  await expect(
    page.getByRole('img', { name: '原件第 1 页', exact: true }),
  ).toBeVisible()

  await page.getByRole('button', { name: '放大文档' }).click()
  await end(page)
  await expect(page.getByRole('img', { name: '原件第 12 页' })).toBeVisible()
})

test('长表格往下滚动自动续读', async ({ page, baseURL }) => {
  const { item } = await openArchive(page, baseURL, 'csv')

  await item.click()

  const table = page.getByRole('region', { name: /单元格/ })

  await expect(table.getByText('record-1', { exact: true })).toBeVisible()
  await expect(table.getByText('record-100')).toHaveCount(0)
  await table.evaluate((el) => (el.scrollTop = el.scrollHeight))
  await expect(table.getByText('record-100')).toBeVisible()
  await table.evaluate((el) => (el.scrollTop = el.scrollHeight))
  await expect(table.getByText('record-234')).toBeVisible()
})

test('从助手引用定位到指定幻灯片，再向上和向下滚动', async ({
  page,
  baseURL,
}) => {
  const fetched: number[] = []

  const pngs: Buffer[] = []

  for (const color of ['#2f719d', '#efaf4f', '#397c64']) {
    await page.setContent('<body style="background:' + color + '">')

    pngs.push(
      await page.screenshot({
        clip: { x: 0, y: 0, width: 320, height: 180 },
      }),
    )
  }

  await openArchive(
    page,
    baseURL,
    'pptx',
    '/experience?sourceId=' + sourceId + '&versionId=' + versionId + '&page=5',
    async () => {
      await page.route('**/api/experience-file-view', async (route) => {
        const { page: target } = route.request().postDataJSON()

        if (target === 9 && !fetched.includes(9)) {
          fetched.push(target)

          return route.fulfill({
            status: 503,
            json: { error: '请重新读取第 9 页' },
          })
        }

        fetched.push(target)

        return route.fulfill({
          contentType: 'image/png',
          body: pngs[target % 3],
          headers: {
            'x-file-view-label': encodeURIComponent('幻灯片 ' + target),
            'x-file-view-page-count': '9',
          },
        })
      })
    },
  )

  await expect(page.getByRole('img', { name: '幻灯片 5' })).toBeInViewport()
  await expect(number(page)).toHaveValue('5')
  expect(fetched[0]).toBe(5)
  expect(fetched).not.toContain(1)
  await end(page)
  await expect(page.getByText('请重新读取第 9 页')).toBeVisible()
  await page.getByRole('button', { name: '重新预览' }).click()
  await expect(page.getByRole('img', { name: '幻灯片 9' })).toBeInViewport()
  await viewport(page).press('Home')
  await expect(page.getByRole('img', { name: '幻灯片 1' })).toBeInViewport()
})

test('短屏键盘上传、超限拒绝与确认保存', async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 960, height: 460 })
  await page.emulateMedia({ reducedMotion: 'reduce' })

  const { requests, writes } = await openArchive(page, baseURL)
  const trigger = page.locator('[data-experience-upload]')

  await trigger.press('Enter')

  const dialog = page.getByRole('dialog')
  const save = dialog.getByRole('button', { name: '保存', exact: true })
  const choose = dialog.getByRole('button', { name: '选择文件' })

  const [picker] = await Promise.all([
    page.waitForEvent('filechooser'),
    choose.press('Enter'),
  ])

  await picker.setFiles({
    name: '大文件.bin',
    mimeType: 'application/octet-stream',
    buffer: Buffer.alloc(10 * 1024 * 1024 + 1),
  })

  await expect(dialog.getByRole('alert')).toContainText('文件超过 10 MB')
  await expect(save).toBeDisabled()

  await dialog.locator('input[type=file]').setInputFiles({
    name: '记录.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from(''),
  })

  await expect(dialog.getByRole('alert')).toHaveCount(0)
  await expect(save).toBeInViewport()
  expect(requests).toEqual([])
  await save.click()
  await expect(dialog).toHaveCount(0)
  expect(requests).toEqual(['save-archive'])

  expect(writes).toEqual([
    expect.objectContaining({
      action: 'save-archive',
      operationId: expect.any(String),
      replayOnly: false,
      name: '记录.txt',
    }),
  ])

  expect(writes[0]).not.toHaveProperty('sourceId')
  expect(writes[0]).not.toHaveProperty('expectedRevision')
  await expect(page.getByRole('button', { name: '打开记录.txt' })).toBeVisible()
  await trigger.click()
  await expect(choose).toBeVisible()
  await expect(save).toBeDisabled()
})

test('下载原件、上传新版本与再次打开', async ({ page, baseURL }) => {
  const { name, item, writes } = await openArchive(page, baseURL)

  await item.click()
  await expect(number(page)).toHaveValue('1')

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: '下载原件' }).click(),
  ])

  expect(download.suggestedFilename()).toBe(name)

  const update = async () => {
    await page.getByRole('button', { name: '更多资料操作' }).click()
    await page.getByRole('menuitem', { name: '上传新版本' }).click()
  }

  await update()

  const dialog = page.getByRole('dialog')
  const files = dialog.locator('input[type=file]')

  await expect(files).not.toHaveAttribute('multiple')

  await files.setInputFiles({
    name: '修订稿.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('修订'),
  })

  await expect(
    dialog.getByRole('button', { name: '继续添加文件' }),
  ).toHaveCount(0)

  await dialog.getByRole('button', { name: '保存', exact: true }).click()
  await expect(dialog).toHaveCount(0)

  expect(writes).toEqual([
    expect.objectContaining({
      action: 'replace-archive',
      sourceId,
      expectedRevision: sourceRevision,
      replayOnly: false,
      operationId: expect.any(String),
      name,
      extracted: expect.objectContaining({ sourceName: '修订稿.txt' }),
    }),
  ])

  expect(writes[0]).not.toHaveProperty('expectedName')
  await expect(page.getByText('修订', { exact: true })).toBeVisible()
  await update()
  await expect(dialog.getByRole('button', { name: '选择文件' })).toBeVisible()
})
