import { expect, test } from '../../support/playwright/test'
import { setupNetwork } from '../../support/playwright/network'
import { signIn } from '../../support/playwright/auth'

test.beforeEach(async ({ page, baseURL }) => {
  await setupNetwork(page, baseURL)
  await signIn(page)

  await page.route('https://p0.invalid/rest/v1/**', (route) => {
    const name = new URL(route.request().url()).pathname.split('/').pop()

    if (name === 'list_experience_sources')
      return route.fulfill({ json: { items: [], total: 0 } })

    if (name === 'get_ai_quota')
      return route.fulfill({
        json: {
          plan: 'free',
          unlimited: false,
          remaining: 30,
          used_today: 0,
          daily_limit: 30,
          quota_date: new Date().toISOString().slice(0, 10),
          reset_at: new Date(Date.now() + 3600000).toISOString(),
        },
      })

    return route.fulfill({
      json: [],
      headers: {
        'access-control-expose-headers': 'content-range',
        'content-range': '*/0',
      },
    })
  })
})

test('空对话直接输入，打开参考资料和关闭画布不丢草稿', async ({ page }) => {
  await page.goto('/assistant')

  const input = page.getByRole('combobox', { name: '发送给 AI 助手的消息' })

  await input.fill('/润色工作')

  await expect(
    page.getByRole('option', { name: '优化这段经历', exact: true }),
  ).toBeVisible()

  await expect(page.getByText('润色工作或项目经历')).toHaveCount(0)
  await input.press('Escape')
  await expect(input).toBeFocused()
  await input.fill('检查这一段')

  const references = page.getByRole('button', { name: /添加简历或岗位/ })

  await references.click()
  await expect(page.getByPlaceholder('搜索简历或职位')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(references).toBeFocused()
  await page.getByRole('button', { name: '打开画布' }).click()
  await page.getByRole('button', { name: '收起画布' }).click()
  await expect(input).toHaveValue('检查这一段')
  await expect(page.getByText('引用对话', { exact: true })).toHaveCount(0)
})

test('优化没有报告时不展示统计，空选择器可直接创建并回焦', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/optimize')

  const choose = page.getByRole('button', { name: '选择简历' })

  await expect(choose).toBeVisible()
  await expect(page.getByText('修复清单')).toHaveCount(0)

  for (let i = 0; i < 2; i++) {
    await choose.click()

    const create = page.getByRole('button', { name: '创建简历' })

    await expect(create).toBeEnabled()

    if (!i) {
      await create.click()

      await expect(
        page.getByRole('button', { name: /新建空白简历/ }),
      ).toBeVisible()

      await page.keyboard.press('Escape')
      await expect(page.locator('[data-slot="dialog-content"]')).toHaveCount(1)
      await expect(create).toBeFocused()
    } else {
      const upload = page.getByRole('button', {
        name: '导入旧简历',
        exact: true,
      })

      await upload.click()
      await expect(page.getByRole('button', { name: '选择文件' })).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(upload).toBeFocused()
    }

    await page.keyboard.press('Escape')
    await expect(choose).toBeFocused()
  }
})

test('职业档案空库只留一组可用的上传和粘贴入口', async ({ page }) => {
  await page.goto('/experience')
  await expect(page.getByText('还没有职业档案')).toBeVisible()
  await expect(page.getByRole('button', { name: '批量选择' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '上传资料' })).toHaveCount(1)
  await page.getByRole('button', { name: '粘贴文字' }).click()

  await expect(page.getByRole('textbox', { name: '资料内容' })).toBeVisible()

  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('320 像素下减少动效仍可切换和恢复主题', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 780 })
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' })
  await page.goto('/profile')

  const section = page.getByRole('group', { name: '外观偏好' })

  await expect(section).toContainText('浅色主题')
  await section.getByText('深色', { exact: true }).click()
  await expect(section).toContainText('深色主题')
  await page.reload()
  await expect(section.getByRole('radio', { name: '深色' })).toBeChecked()
  await expect(section).toContainText('深色主题')
  await section.getByText('跟随系统').click()
  await expect(section).toContainText('浅色主题')
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' })
  await expect(section).toContainText('深色主题')

  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  )
})

for (const closed of [false, true])
  test(
    '新对话首次添加岗位，' +
      (closed ? '尊重之前关闭画布的偏好' : '展示求职看板'),
    async ({ page }) => {
      if (closed)
        await page.addInitScript(() =>
          localStorage.setItem('gresume:assistant:canvas-open', 'false'),
        )

      await page.route('https://p0.invalid/rest/v1/company?*', (route) =>
        route.fulfill({
          json: [
            {
              id: '7b31666b-0b08-40af-80c1-8b0fbc1982a0',
              company: '青山科技',
              position: '设计师',
              status: 'saved',
            },
          ],
        }),
      )

      await page.goto('/assistant')
      await page.getByRole('button', { name: /添加简历或岗位/ }).click()
      await page.getByRole('option', { name: /青山科技/ }).click()
      await expect(page.getByText(/青山科技.*设计师/).first()).toBeVisible()

      if (closed) await page.getByRole('button', { name: '打开画布' }).click()

      await expect(page.getByRole('tab', { name: '求职看板' })).toHaveAttribute(
        'aria-selected',
        'true',
      )
    },
  )

test('模板库空目录不显示无效重置，筛选无匹配时可以清除', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 844 })

  await page.route(
    'https://p0.invalid/rest/v1/rpc/official_resume_template_facets',
    (r) => r.fulfill({ json: { styles: ['简约'], layouts: ['单栏'] } }),
  )

  await page.goto('/template')

  const empty = page.getByText('暂时没有可用模板')
  const reset = page.getByRole('button', { name: '清除筛选' })

  await expect(empty).toBeVisible()
  await expect(reset).toHaveCount(0)
  await expect(page.getByRole('button', { name: '重置' })).toHaveCount(0)
  await page.getByRole('button', { name: '简约', exact: true }).click()
  await expect(page.getByText('没有符合筛选条件的模板')).toBeVisible()
  await reset.click()
  await expect(empty).toBeVisible()
  await expect(reset).toHaveCount(0)
})
