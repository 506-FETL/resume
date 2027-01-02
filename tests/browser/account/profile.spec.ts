import { expect, test } from '../../support/playwright/test'
import { ownerId } from '../../support/playwright/auth'
import { setupNetwork } from '../../support/playwright/network'

const testUser = {
  id: ownerId,
  aud: 'authenticated',
  email: 'lin@example.com',
  email_confirmed_at: '2026-11-20T08:00:00Z',
  user_metadata: { full_name: '林知夏' },
  app_metadata: { provider: 'email' },
  created_at: '2026-11-20T08:00:00Z',
  updated_at: '2026-11-21T08:00:00Z',
  last_sign_in_at: '2026-11-22T08:00:00Z',
}

const quota = {
  plan: 'free',
  unlimited: false,
  remaining: 18,
  used_today: 12,
  daily_limit: 30,
  reset_at: '2026-11-22T08:00:00Z',
}

test.beforeEach(async ({ page, baseURL }) => {
  await setupNetwork(page, baseURL)

  await page.addInitScript((user) => {
    const key = 'sb-p0-auth-token'

    if (!localStorage.getItem(key))
      localStorage.setItem(
        key,
        JSON.stringify({
          access_token: [
            btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' })),
            btoa(
              JSON.stringify({
                sub: user.id,
                exp: Math.floor(Date.now() / 1000) + 3600,
              }),
            ),
            'cDA',
          ]
            .map((part) =>
              part.replace(/=+$/, '').replaceAll('+', '-').replaceAll('/', '_'),
            )
            .join('.'),
          refresh_token: 'p0-refresh',
          expires_at: Math.floor(Date.now() / 1000) + 3600,
          token_type: 'bearer',
          user,
        }),
      )
  }, testUser)

  await page.route('https://p0.invalid/rest/v1/**', (route) =>
    route.fulfill({
      json: route.request().url().includes('get_ai_quota') ? quota : [],
      headers: {
        'access-control-expose-headers': 'content-range',
        'content-range': '*/0',
      },
    }),
  )
})

for (const width of [1440, 390, 320]) {
  test('个人信息骨架与资料对齐 · ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 })
    await page.emulateMedia({ reducedMotion: 'reduce' })

    let release!: () => void

    const gate = new Promise<void>((resolve) => {
      release = resolve
    })

    await page.route('**/src/pages/profile/index.tsx*', async (route) => {
      await gate
      await route.continue()
    })

    const sections = page.locator(
      'section[aria-label="个人资料"], section[aria-label="登录与安全"], section[aria-label="AI 每日额度"], section[aria-label="AI 服务"], fieldset:has(legend:text("外观偏好"))',
    )

    const measure = () =>
      sections.evaluateAll((elements) =>
        elements.map((el) => {
          const { x, y, width, height } = el.getBoundingClientRect()

          return [x, y, width, height].map(Math.round)
        }),
      )

    await page.goto('/profile', { waitUntil: 'domcontentloaded' })
    await expect(page.getByLabel('正在加载个人信息')).toBeVisible()
    await expect(sections).toHaveCount(5)

    const systemTheme = page.getByRole('radio', { name: '跟随系统' })

    await expect(systemTheme).toHaveCount(0)
    await page.evaluate(() => document.fonts.ready)

    const pending = await measure()

    release()

    await expect(
      page.getByRole('button', { name: '编辑用户名', exact: true }),
    ).toBeVisible()

    await expect(
      page.getByRole('progressbar', { name: '今日剩余额度' }),
    ).toHaveAttribute('aria-valuenow', '60')

    await expect.poll(measure).toEqual(pending)
    await expect(systemTheme).toBeEnabled()
    await page.getByText('深色', { exact: true }).click()
    await expect(page.getByRole('radio', { name: '深色' })).toBeChecked()
    await page.getByText('跟随系统', { exact: true }).click()
    await expect(systemTheme).toBeChecked()
    expect(pending[0][1] === pending[1][1]).toBe(width === 1440)

    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width)
  })
}

test('用户名原位编辑，取消、失败重试、保存回焦并读回', async ({ page }) => {
  let attempts = 0
  let saved = ''

  await page.route('https://p0.invalid/auth/v1/user*', async (route) => {
    const metadata = route.request().postDataJSON().data
    const { full_name: name } = metadata

    expect(metadata).toEqual({ full_name: '林青' })

    attempts++

    if (attempts === 1)
      return route.fulfill({ status: 400, json: { message: 'test error' } })

    saved = name

    await route.fulfill({
      json: { ...testUser, user_metadata: { full_name: name } },
    })
  })

  await page.route('https://p0.invalid/rest/v1/profiles*', (route) => {
    expect(route.request().method()).toBe('GET')

    return route.fulfill({ json: [] })
  })

  await page.goto('/profile')

  const edit = page.getByRole('button', { name: '编辑用户名', exact: true })
  const input = page.getByRole('textbox', { name: '用户名' })

  await edit.click()
  await expect(input).toBeFocused()
  await input.fill('临时修改')
  await input.press('Escape')
  await expect(edit).toBeFocused()
  await edit.press('Enter')
  await expect(input).toHaveValue(testUser.user_metadata.full_name)
  await input.fill(' ')
  await input.press('Enter')
  await expect(page.getByText('用户名不能为空')).toBeVisible()
  await input.fill('林青')
  await input.press('Enter')
  await expect(page.getByText('用户名保存未确认，请刷新后核对')).toBeVisible()
  await expect(input).toHaveValue('林青')
  await page.getByRole('button', { name: '保存用户名' }).click()
  await expect(edit).toBeFocused()
  expect(saved).toBe('林青')
  expect(attempts).toBe(2)
  await page.reload()

  await expect(page.getByRole('region', { name: '个人资料' })).toContainText(
    '林青',
  )
})

test('更换邮箱保留已验证地址，切换主题不丢草稿', async ({ page }) => {
  let requested = ''

  await page.route('https://p0.invalid/auth/v1/user*', (route) => {
    if (route.request().method() === 'GET')
      return route.fulfill({ json: testUser })

    requested = route.request().postDataJSON().email

    if (requested === 'used@example.com')
      return route.fulfill({
        status: 422,
        headers: { 'x-supabase-api-version': '2024-01-01' },
        json: {
          code: 'email_exists',
          error_code: 'email_exists',
          msg: 'Email already registered',
        },
      })

    return route.fulfill({ json: { ...testUser, new_email: requested } })
  })

  await page.goto('/profile')

  const edit = page.getByRole('button', { name: '更换邮箱' })
  const input = page.getByLabel('新邮箱地址')

  await edit.click()
  await input.fill('invalid')
  await input.press('Enter')
  await expect(page.getByText('请输入有效的邮箱地址')).toBeVisible()
  expect(requested).toBe('')
  await input.fill('used@example.com')
  await input.press('Enter')
  await expect(page.getByText(/邮箱已注册/)).toBeVisible()
  await expect(input).toBeFocused()
  await input.fill('new@example.com')
  await page.getByText('浅色', { exact: true }).click()
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('radio', { name: '深色' })).toBeChecked()
  await expect(input).toHaveValue('new@example.com')
  await input.press('Enter')
  await expect(edit).toBeFocused()

  await expect(
    page.getByText('请查收验证邮件，按邮件提示完成更换'),
  ).toBeVisible()

  expect(requested).toBe('new@example.com')

  const login = page.getByRole('region', { name: '登录与安全' })

  await expect(login).toContainText(testUser.email)
  await expect(login).toContainText('已验证')
  await expect(login).not.toContainText(requested)
})

test('额度失败可重试，用尽与不限额分开显示', async ({ page }) => {
  let attempts = 0

  await page.route('**/rpc/get_ai_quota*', (route) => {
    attempts++

    if (attempts === 1)
      return route.fulfill({ status: 400, json: { message: 'test error' } })

    return route.fulfill({
      json: { ...quota, used_today: 30, remaining: 0, unlimited: attempts > 2 },
    })
  })

  await page.goto('/profile')

  const section = page.getByRole('region', { name: 'AI 每日额度' })

  await expect(section).toContainText('额度加载失败')
  await section.getByRole('button', { name: '重试' }).click()

  await expect(section.getByRole('progressbar')).toHaveAttribute(
    'aria-valuenow',
    '0',
  )

  await page.reload()
  await expect(section).toContainText('无限额度')
  await expect(section.getByRole('progressbar')).toHaveCount(0)
})

test('密码、额度弹窗和头像裁剪可以反复打开并回焦', async ({ page }) => {
  await page.goto('/profile')

  const dialog = page.getByRole('dialog')
  const buttons = ['修改密码', '额度说明', '更换头像']

  // 加载骨架与正式页面都有标题，使用正文就绪后的标题生成裁剪样本。
  await expect(
    page.getByRole('button', { name: '编辑用户名', exact: true }),
  ).toBeVisible()

  const avatar = await page.locator('h1').screenshot()

  for (const name of buttons) {
    const button = page.getByRole('button', { name, exact: true })

    const open = async () => {
      await button.focus()

      if (name === '更换头像') {
        const chooser = page.waitForEvent('filechooser')

        await button.press('Enter')

        await (
          await chooser
        ).setFiles({
          name: 'avatar.png',
          mimeType: 'image/png',
          buffer: avatar,
        })

        await expect(
          dialog.getByRole('button', { name: '保存头像' }),
        ).toBeEnabled()
      } else await button.press('Enter')

      await expect(dialog).toBeVisible()
    }

    for (let round = 0; round < 2; round++) {
      await open()
      await page.keyboard.press('Escape')
      await expect(dialog).toHaveCount(0)
      await expect(button).toBeFocused()
    }
  }
})

test('无限额度的光带在资料页和菜单内向右流动，减少动效时保留静态刻度', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })

  await page.route('**/rpc/get_ai_quota*', (r) =>
    r.fulfill({ json: { ...quota, unlimited: true, plan: 'root' } }),
  )

  await page.goto('/profile')

  const section = page.locator('section[aria-label="AI 每日额度"]')

  await expect(section).toContainText('无限额度')
  await page.getByRole('button', { name: /林知夏.*lin@example/ }).click()

  const menu = page.getByRole('menu')

  await expect(menu).toContainText('无限')

  for (const surface of [section, menu]) {
    const rail = surface.locator('[data-quota-unlimited]')

    await expect(rail).toBeVisible()
    await expect(rail.locator('svg')).toHaveCount(0)
    await expect(rail).toHaveCSS('height', '16px')
    await expect(rail).toHaveCSS('mask-image', /repeating-linear-gradient/)
    await expect(surface.getByLabel(/无限额度动画/)).toHaveCount(0)
    await expect(surface.getByRole('progressbar')).toHaveCount(0)

    for (const layer of ['.quota-energy', '.quota-wave']) {
      const wave = rail.locator(layer)

      await expect(wave).toHaveCSS('animation-iteration-count', 'infinite')

      const offsets = await wave.evaluate((el) => {
        const [animation] = el.getAnimations()
        const duration = Number(animation.effect?.getTiming().duration)
        const track = el.parentElement!.getBoundingClientRect()

        animation.pause()

        return [0, 0.5, 0.999, 1.001].map((time) => {
          animation.currentTime = time * duration

          return (el.getBoundingClientRect().left - track.left) / track.width
        })
      })

      expect(offsets[0]).toBeCloseTo(-1)
      expect(offsets[1]).toBeCloseTo(-0.5)
      expect(offsets[2]).toBeCloseTo(0)
      expect(offsets[3]).toBeCloseTo(-1)
    }
  }

  await page.emulateMedia({ reducedMotion: 'reduce' })

  for (const surface of [section, menu]) {
    const rail = surface.locator('[data-quota-unlimited]')

    await expect(rail).toBeVisible()
    await expect(rail).toHaveCSS('height', '16px')
    await expect(rail).toHaveCSS('mask-image', /repeating-linear-gradient/)
    await expect(rail.locator('.quota-energy, .quota-wave')).toHaveCount(0)

    expect(
      await rail.evaluate((el) => el.getAnimations({ subtree: true }).length),
    ).toBe(0)
  }

  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 320, height: 680 })
  await expect(section).toContainText('无限额度')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await expect(section.locator('.quota-energy')).toBeVisible()
})

for (const width of [1440, 390, 320]) {
  test(
    '个人 AI 连接测试失败可订正、切换、编辑和清理 · ' + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 820 })

      if (width === 320) await page.emulateMedia({ reducedMotion: 'reduce' })

      type Row = {
        id: string
        revision: string
        name: string
        base_url: string
        model: string
        fast_model: string
        active: boolean
      }

      let saved: Row | undefined
      let saves = 0

      await page.route('**/rest/v1/ai_connections*', (r) =>
        r.fulfill({ json: saved ? [saved] : [] }),
      )

      await page.route('**/functions/v1/llm-proxy/connections', (r) => {
        const { action, apiKey, id, name, model, base_url, fast_model } = r
          .request()
          .postDataJSON()

        if (action === 'save') {
          saves++

          if (saves === 1)
            return r.fulfill({
              status: 400,
              json: { error: 'connection_error', message: 'API Key 无效' },
            })

          expect(apiKey).toBe(saves === 2 ? 'synthetic-key' : '')
          expect(fast_model).toBe('fast-test')
          expect(model).toBe(saves === 3 ? 'my-model' : 'gpt-6-luna')

          saved = {
            id,
            name,
            base_url,
            model,
            fast_model,
            active: !!saved?.active,
            revision: crypto.randomUUID(),
          }
        } else if (action === 'delete') saved = undefined
        else if (saved) saved.active = action === 'activate'

        return r.fulfill({ json: { ok: true } })
      })

      await page.goto('/profile')

      const panel = page.getByRole('region', { name: 'AI 服务' })
      const add = panel.getByRole('button', { name: '添加连接' })
      const dialog = page.locator('[data-slot=dialog-content]')

      for (let i = 0; i < 2; i++) {
        await add.click()
        await expect(dialog).toBeVisible()
        await page.keyboard.press('Escape')
        await expect(dialog).toHaveCount(0)
        await expect(add).toBeFocused()
      }

      await add.click()
      await page.keyboard.press('Escape')
      await add.click()
      await expect(dialog).toBeVisible()

      const provider = dialog.getByRole('combobox', { name: '服务商' })

      const model = dialog.getByRole('combobox', {
        name: '模型 ID',
        exact: true,
      })

      const advanced = dialog.getByRole('button', {
        name: '连接名称和快速模型',
      })

      const link = dialog.getByRole('link', { name: '获取密钥' })

      await expect(link).toHaveAttribute(
        'href',
        'https://platform.deepseek.com/api_keys',
      )

      await expect(dialog).toContainText('测试可能产生费用')
      expect((await link.boundingBox())?.height).toBeGreaterThanOrEqual(30)

      await expect(dialog.getByLabel('连接名称', { exact: true })).toHaveCount(
        0,
      )

      await expect(provider.locator('img')).toBeVisible()
      await expect(model).toHaveValue('deepseek-v4-pro')
      await dialog.getByLabel('API Key').fill('preserved-key')

      const toggle = dialog.getByRole('button', { name: '切换选项' })

      // 同一轮任务内点遮罩，覆盖弹层已展开、外部监听尚未注册的时机。
      const expanded = await toggle.evaluate(
        async (button: HTMLButtonElement) => {
          button.click()
          await Promise.resolve()

          const state = document
            .getElementById('ai-model')
            ?.getAttribute('aria-expanded')

          document.querySelector('[data-slot="dialog-overlay"]')!.dispatchEvent(
            new PointerEvent('pointerdown', {
              bubbles: true,
              pointerType: 'mouse',
            }),
          )

          return state
        },
      )

      expect(expanded).toBe('true')
      await expect(model).toHaveAttribute('aria-expanded', 'false')
      await expect(dialog).toBeVisible()
      await toggle.click()
      await expect(model).toHaveAttribute('aria-expanded', 'true')
      await page.mouse.click(4, 12)
      await expect(model).toHaveAttribute('aria-expanded', 'false')
      await expect(dialog.getByLabel('API Key')).toHaveValue('preserved-key')
      await model.click()
      await dialog.getByRole('heading').click()
      await expect(model).toHaveAttribute('aria-expanded', 'false')
      await model.click()
      await dialog.getByLabel('API Key').click()
      await expect(model).toHaveAttribute('aria-expanded', 'false')
      await expect(dialog.getByLabel('API Key')).toBeFocused()
      await model.click()

      await page
        .getByRole('option', { name: 'deepseek-flash', exact: true })
        .click()

      await expect(model).toHaveValue('deepseek-flash')
      await model.fill('pro')

      await expect(
        page.getByRole('option', { name: 'deepseek-flash' }),
      ).toHaveCount(0)

      await model.press('ArrowDown')
      await model.press('Enter')
      await expect(model).toHaveValue('deepseek-v4-pro')
      await dialog.getByLabel('API Key').fill('previous-key')
      await provider.click()
      await page.getByRole('option', { name: 'OpenAI', exact: true }).click()
      await expect(dialog.getByLabel('API Key')).toHaveValue('')

      await expect(link).toHaveAttribute(
        'href',
        'https://platform.openai.com/api-keys',
      )

      await advanced.focus()
      await advanced.press('Enter')

      const fast = dialog.getByLabel('快速模型 ID（可选）')

      await fast.click()

      await expect(
        page.getByRole('option', { name: 'deepseek-flash' }),
      ).toHaveCount(0)

      await page
        .getByRole('option', { name: 'gpt-6.3-astra', exact: true })
        .click()

      await expect(fast).toHaveValue('gpt-6.3-astra')
      await fast.fill('fast-test')
      await fast.press('Escape')
      await expect(dialog).toBeVisible()
      await advanced.click()
      await advanced.click()
      await expect(fast).toHaveValue('fast-test')
      await advanced.click()
      await expect(fast).toBeHidden()

      await expect(dialog.getByLabel('模型 ID', { exact: true })).toHaveValue(
        'gpt-6-luna',
      )

      const key = dialog.getByLabel('API Key')

      await key.fill('invalid')

      const submit = dialog.getByRole('button', { name: '测试并保存' })

      await submit.click()
      await expect(dialog.getByRole('alert')).toHaveText('API Key 无效')
      await key.fill('synthetic-key')

      expect(
        await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth),
      ).toBe(true)

      await submit.click()
      await expect(dialog).toHaveCount(0)
      await expect(panel.getByText('OpenAI', { exact: true })).toBeVisible()
      await panel.getByRole('button', { name: '启用' }).click()
      await expect(dialog).toContainText('https://api.openai.com/v1')
      await dialog.getByRole('button', { name: '启用连接' }).click()
      await expect(panel.getByText('切回平台')).toBeVisible()

      await expect(
        panel.getByRole('button', { name: '删除 OpenAI' }),
      ).toHaveCount(0)

      await panel.getByRole('button', { name: '编辑 OpenAI' }).click()
      await expect(key).toHaveValue('')
      await advanced.click()
      await expect(fast).toHaveValue('fast-test')
      await advanced.click()
      await dialog.getByLabel('模型 ID', { exact: true }).fill('my-model')
      await submit.click()
      await expect(panel).toContainText('my-model')
      await expect(dialog).toHaveCount(0)

      expect(
        await page.evaluate(() =>
          [JSON.stringify(localStorage), JSON.stringify(sessionStorage)].join(
            '',
          ),
        ),
      ).not.toContain('synthetic-key')

      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(width)

      await panel.getByRole('button', { name: '切回平台' }).click()
      await dialog.getByRole('button', { name: '切回平台' }).click()
      await panel.getByRole('button', { name: '删除 OpenAI' }).click()
      await dialog.getByRole('button', { name: '删除连接' }).click()
      await expect(dialog).toHaveCount(0)
      await expect(panel).toBeVisible()
      await expect(panel.getByText('OpenAI')).toHaveCount(0)
      expect(saves).toBe(3)
    },
  )
}
