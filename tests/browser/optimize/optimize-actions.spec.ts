import { expect, test } from '../../support/playwright/test'
import { readFile } from 'node:fs/promises'
import { openTools } from './optimize-fixture'
import { resumeId } from '../fixtures/cloud'
import { openAssistant } from '../fixtures/assistant/actions'
import { signIn } from '../../support/playwright/auth'

for (const width of [320, 1366]) {
  test(
    '原文批注常显，详情可编辑、还原、下载及应用 ' + width,
    async ({ page, baseURL }) => {
      await page.setViewportSize({ width, height: width === 320 ? 640 : 900 })

      await page.emulateMedia({
        reducedMotion: width === 320 ? 'reduce' : 'no-preference',
      })

      const { report, cloud } = await openTools(page, baseURL)
      const f = report.findings.medium[0]

      const locate = {
        path: 'work_experience.items[0].workInfo',
        entryId: cloud.config.work_experience.items[0].entryId,
        sectionLabel: '工作经历',
        itemLabel: '工作 1',
        fieldLabel: '工作描述',
      }

      const before = cloud.config.work_experience.items[0].workInfo

      f.locate = locate
      f.title = '补充组件库的具体工作'
      f.why.evidence = [{ text: '重构 React 组件库', rawValue: before, locate }]

      Object.assign(f.fix.suggestions[0], {
        locate,
        kind: 'replace_text',
        valueType: 'html_string',
        before,
        after: '<p>整理组件库。</p>',
      })

      await page.reload()

      await page.evaluate(() => {
        navigator.clipboard.writeText = async (text) => {
          document.body.dataset.copied = text
        }
      })

      const btn = (name: string | RegExp) => page.getByRole('button', { name })
      const source = page.getByRole('region', { name: '简历原文' })
      const tab = (name: string | RegExp) => page.getByRole('tab', { name })

      if (width < 1024) {
        await btn('评分详情').click()

        for (const name of [
          '岗位定位与相关性',
          '内容充分度',
          '成果与证据强度',
          'ATS 可解析性',
          '表达与阅读体验',
        ]) {
          const item = btn(new RegExp(name))

          await item.click()
          await expect(item).toHaveAttribute('aria-expanded', 'true')
          await item.click()
        }

        await btn('收起详情').click()
        await tab('简历原文').click()
      }

      const other = source.getByRole('button', {
        name: /工作描述，补充组件库的具体工作/,
      })

      const quote = other.getByText('重构 React 组件库', { exact: true })

      await expect(other).toHaveAttribute('aria-pressed', 'false')
      await expect(quote).toHaveCSS('text-decoration-line', 'underline')
      await expect(quote).toHaveCSS('text-decoration-style', 'dashed')
      await expect(quote).toHaveCSS('background-image', 'none')
      await expect(other.locator('svg')).toHaveCount(0)
      await other.press('Enter')

      await expect(
        page
          .getByRole('region', { name: '修改建议' })
          .getByRole('button', { name: /补充组件库的具体工作.*警告/ }),
      ).toBeFocused()

      if (width < 1024) await tab('简历原文').click()

      await expect(source.locator('mark')).toHaveText('重构 React 组件库')

      await expect(source.locator('mark')).toHaveCSS(
        'text-decoration-style',
        'dashed',
      )

      await expect(source.locator('mark')).toHaveCSS(
        'background-image',
        /linear-gradient/,
      )

      await expect(source.locator('mark')).toHaveCSS(
        'animation-name',
        width === 320 ? 'none' : 'resume-marker',
      )

      await source.getByRole('button', { name: /意向岗位，/ }).click()
      await btn('查看详情').click()

      const box = page.getByRole('dialog')

      const action = (name: string) =>
        box.getByRole('button', { name, exact: true })

      await tab('查看代码').click()
      await action('复制代码').last().click()

      await expect(page.locator('body')).toHaveAttribute(
        'data-copied',
        /前端开发工程师/,
      )

      const download = page.waitForEvent('download')

      await action('下载代码').first().click()

      const file = await download

      expect(JSON.parse(await readFile(await file.path(), 'utf8'))).toEqual([
        '前端开发',
      ])

      await tab('自定义').click()
      await action('编辑').click()

      const field = box.locator('[contenteditable=true]').first()

      await field.fill('还原前的草稿')
      await action('还原').click()
      await expect(field).toHaveText('前端开发工程师')
      await field.fill('前端研发工程师')
      await action('确定').click()
      await tab('修改对比').click()

      await expect(
        box.getByText('前端研发工程师', { exact: true }),
      ).toBeVisible()

      await action('确认应用').click()
      await expect(box).toHaveCount(0)

      await expect
        .poll(() => cloud.config.job_intent.jobIntent)
        .toBe('前端研发工程师')

      await tab(/已处理 1/).click()
      await btn('查看详情').click()
      await expect(box.getByText('已处理')).toBeVisible()
      await expect(box.getByRole('tab', { name: '自定义' })).toHaveCount(0)
      await box.getByRole('button', { name: '关闭' }).last().click()
      await tab(/待处理 1/).click()
      await expect(btn('应用修改')).toBeVisible()
    },
  )

  test(
    '三个工具分别打开，选择、编辑、还原、查找和刷新 ' + width,
    async ({ page, baseURL }) => {
      await page.setViewportSize({ width, height: width === 320 ? 640 : 900 })

      const { cloud, reads } = await openTools(page, baseURL, ({ config }) => {
        const work = config.work_experience.items[0]

        config.work_experience.items.push({
          ...work,
          entryId: 'second',
          companyName: '青山科技',
          workInfo: '参与设计评审。',
        })
      })

      await page.evaluate(() => {
        navigator.clipboard.writeText = async (text) => {
          document.body.dataset.copied = text
        }
      })

      const launch = (name: RegExp) =>
        page.getByRole('button', { name }).first().click()

      const d = page.getByRole('dialog')
      const button = (name: string | RegExp) => d.getByRole('button', { name })

      const close = async () => {
        await page.keyboard.press('Escape')
        await expect(d).toHaveCount(0)
      }

      await launch(/修改建议/)
      await button('多选').click()
      await button('全选可用项').click()
      await expect(d.getByRole('checkbox', { checked: true })).toHaveCount(1)
      await button('取消多选').click()
      await button('编辑').first().click()

      const job = d.getByRole('textbox', { name: /修改.*意向岗位/ })

      await job.fill('测试岗位')
      await button('还原建议').first().click()
      await expect(job).toHaveValue('前端开发工程师')
      await button('取消').first().click()
      await close()
      expect(cloud.calls).toHaveLength(0)
      await launch(/ATS 预览/)

      if (width < 768) {
        await button(/项需要核对/).click()
        await expect(d.getByText('请填写电话或邮箱')).toBeVisible()
        await button(/项需要核对/).click()
      }

      const search = d.getByLabel('查找简历文字')

      await search.fill('React')
      await search.press('Enter')
      await expect(d.getByText('2 / 2', { exact: true })).toBeVisible()
      await search.press('Shift+Enter')
      await expect(d.getByText('1 / 2', { exact: true })).toBeVisible()
      await button('上一处').click()
      await expect(d.getByText('2 / 2', { exact: true })).toBeVisible()
      await search.fill('Rust')
      await expect(d.getByText('未找到')).toBeVisible()
      await expect(button('下一处')).toBeDisabled()

      const count = reads()

      await button('刷新简历').click()
      await expect.poll(reads).toBeGreaterThan(count)
      await expect(search).toHaveValue('Rust')
      await close()
      await launch(/按岗位改写/)
      await expect(d.getByLabel('职位描述', { exact: true })).toBeVisible()
      await d.getByLabel('选择经历原文').click()
      await page.getByRole('option', { name: /青山科技/ }).click()

      await expect(d.getByLabel('经历原文', { exact: true })).toContainText(
        '参与设计评审',
      )

      await button('编辑经历').click()

      const editor = d.locator('[contenteditable=true]').first()

      await expect(editor).toContainText('参与设计评审')
      await editor.fill('新的工作内容')
      await button('取消').click()

      await expect(d.getByLabel('经历原文', { exact: true })).toContainText(
        '参与设计评审',
      )

      expect(cloud.calls).toHaveLength(0)
    },
  )
}

test('简历选择器支持分页、错误恢复、补读分数与零分报告', async ({
  page,
  baseURL,
}) => {
  const { cloud } = await openTools(page, baseURL)

  const rows = Array.from({ length: 11 }, (_, i) => ({
    ...cloud.summary,
    resume_id: i === 0 ? resumeId : 'another-' + i,
    created_at: new Date(Date.now() - 2 * 86_400_000).toISOString(),
    display_name: '云端版本 ' + (i + 1),
  }))

  let fail = true

  await page.route('https://p0.invalid/rest/v1/resume_config?*', (route) => {
    const params = new URL(route.request().url()).searchParams

    if (!params.has('order')) return route.fallback()
    if (fail || params.has('reports.order'))
      return route.fulfill({ status: 400, json: { message: '查询失败' } })

    return route.fulfill({ json: rows.slice(Number(params.get('offset'))) })
  })

  await page.route('https://p0.invalid/rest/v1/latest_ats_reports?*', (route) =>
    route.fulfill({
      json: [{ id: 42, resume_id: resumeId, overall_score: 0 }],
    }),
  )

  await page.getByRole('button', { name: '测试简历' }).click()

  const dialog = page.getByRole('dialog')

  await expect(dialog.getByText(/云端简历加载失败/)).toBeVisible()
  fail = false
  await dialog.getByRole('button', { name: '重试', exact: true }).click()

  await expect(
    dialog.getByText('2 天前', { exact: true }).first(),
  ).toBeVisible()

  await dialog.getByText('加载更多云端简历').click()
  await expect(dialog.getByText('云端版本 11')).toBeVisible()
  await expect(dialog.getByText('检测记录加载失败')).toHaveCount(1)
  await expect(dialog.getByText(/检测状态待确认|未知/)).toHaveCount(0)
  await dialog.getByRole('button', { name: '重试检测记录' }).click()
  await expect(dialog.getByText('0 分', { exact: true })).toBeVisible()
  await dialog.getByText('云端版本 1', { exact: true }).click()
  await expect(dialog).toHaveCount(0)
})

test('无简历时可进入新建和导入，然后回到选择器', async ({ page, baseURL }) => {
  await signIn(page)
  await openAssistant(page, baseURL)

  await page.route('https://p0.invalid/rest/v1/ats?*', (route) =>
    route.fulfill({ json: [] }),
  )

  await page.route('https://p0.invalid/rest/v1/resume_config?*', (route) =>
    route.fulfill({ json: [] }),
  )

  await page.goto('/optimize')
  await page.getByRole('button', { name: '选择简历' }).click()

  for (const name of ['创建简历', '导入旧简历']) {
    const opener = page.getByRole('button', { name, exact: true })

    await opener.click()
    await expect(page.locator('[role=dialog]')).toHaveCount(2)
    await page.keyboard.press('Escape')
    await expect(opener).toBeFocused()
  }
})
