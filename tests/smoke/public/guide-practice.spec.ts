import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { featured } from '../../../src/guides/catalog/featured'

test.use({ javaScriptEnabled: false })

for (const width of [320, 1366]) {
  test('从前端项目区分课程作业和在职分工 · ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 812 })
    await page.goto('/resume-examples/frontend-developer')

    const comparison = page.locator('#frontend-projects')

    await expect(comparison).toContainText('独立完成')
    await expect(comparison).toContainText('后端')
    await expect(comparison).toContainText('断网')
    await expect(comparison).toContainText('刷新')
    await expect(comparison.locator('blockquote')).toHaveCount(2)

    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width)

    await comparison.locator('a[href="/jd-match"]').press('Enter')
    await expect(page.locator('#walkthrough')).toContainText('手工测试')
  })

  test(
    '两个版本都能在投递记录里找到，复制区与下载的表格一致 · ' + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 812 })
      await page.goto('/resume-writing/versions')
      await expect(page.locator('#case')).toContainText('换手机号')

      await page
        .locator('article a[href="/resume-writing/applications"]')
        .click({ timeout: 2000 })

      const sheet = page.getByRole('textbox', { name: '复制到表格' })

      await expect(sheet).toHaveAttribute('readonly', '')

      const rows = (await sheet.inputValue())
        .split('\n')
        .map((r) => r.split('\t'))

      expect(rows.map((r) => r.length)).toEqual([8, 8, 8, 8])
      expect(rows[1]).toContain('社区运营-0603.pdf')
      expect(rows[1].join(' ')).toContain('6 月 10 日')
      expect(rows[2]).toContain('内容编辑-0604.pdf')
      expect(rows[3]).toContain('产品助理-0604.pdf')

      const preview = page.locator('.application-sheet tbody tr')

      for (const [index, row] of rows.slice(1).entries()) {
        const cells = preview.nth(index).locator('td')

        await expect(cells).toHaveText([row[5], row[6]])

        const lines = await cells.last().evaluate((cell) => {
          const range = document.createRange()

          range.selectNodeContents(cell)

          return range.getClientRects().length
        })

        expect(lines).toBe(1)
      }

      const downloading = page.waitForEvent('download', { timeout: 4000 })

      await page.getByRole('link', { name: '下载投递记录表' }).click()

      const file = await downloading

      expect(file.suggestedFilename()).toBe('投递记录表.csv')

      const csv = await readFile(await file.path(), 'utf8')

      expect(csv).toBe(
        '\uFEFF' + rows.map((r) => r.join(',')).join('\r\n') + '\r\n',
      )

      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(width)

      await page.locator('article a[href="/resume-writing/versions"]').click()

      await expect(page.locator('.compare-versions h3')).toHaveText([
        '应聘内容编辑',
        '应聘产品助理',
      ])
    },
  )
}

test('每款模板的 PDF 观察与实测版本相符，旧网址和用模板入口不变', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 780 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/resume-writing/pdf')

  const study = page.locator('#pdf-study')

  await expect(study).toContainText('PDFKit', { timeout: 1500 })
  await expect(study).toContainText('pdftotext')
  await expect(study).toContainText('example.com')
  await expect(study.locator('tbody tr')).toHaveCount(10)

  const download = page.waitForEvent('download')

  await study.locator('a[download]').click()

  const csv = await readFile(await (await download).path(), 'utf8')
  const lines = csv.trim().split(/\r?\n/)

  expect(lines).toHaveLength(11)

  const rows = lines.slice(1).map((line) => line.split(','))

  expect(rows.filter((row) => row[2] === '1')).toHaveLength(6)
  expect(rows.find((row) => row[0] === '浅蓝卡片')?.[2]).toBe('1')
  await expect(study).toContainText('标题和正文一起排在第二页')

  expect(rows.filter((row) => row[4] !== row[5]).map((row) => row[0])).toEqual([
    '深蓝侧栏',
    '墨绿时间线',
    '彩块履历轴',
  ])

  await study.locator('summary').press('Enter')
  await expect(study.getByText(/Chromium 147/)).toBeVisible()

  for (const item of featured) {
    const link = study.locator('a[href="' + item.path + '"]')

    await expect(link.locator('..')).toContainText('v' + item.version)
    await link.click()

    if (item.id === 'default')
      await expect(page).toHaveTitle(/应届生单栏简历模板/)

    await expect(page.locator('.choose')).toHaveAttribute('href', item.use)

    const evidence = page.locator('.print-note')

    if (['default', 'navy-sidebar'].includes(item.id)) {
      await expect(evidence).toContainText('邮箱')
      await expect(evidence).toContainText('第二页')
    }

    await evidence.locator('a[href="/resume-writing/pdf"]').click()

    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(320)
  }
})
