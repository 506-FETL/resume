import { expect, test, type Page } from '../../support/playwright/test'
import { ownerId, signIn } from '../../support/playwright/auth'
import { setupNetwork } from '../../support/playwright/network'

const api = 'https://p0.invalid'
const jobId = '00000000-0000-4000-8000-000000000014'

test.beforeEach(async ({ page, baseURL }) => {
  await setupNetwork(page, baseURL)
})

function watchGuestRequests(page: Page) {
  const privateRequests: string[] = []

  page.on('request', (request) => {
    const { origin, pathname } = new URL(request.url())

    if (
      origin === api &&
      request.method() !== 'OPTIONS' &&
      (pathname.startsWith('/rest/v1/') ||
        pathname.startsWith('/functions/v1/')) &&
      !pathname.startsWith('/rest/v1/official_resume_template_') &&
      pathname !== '/functions/v1/resume-share'
    )
      privateRequests.push(pathname)
  })

  return privateRequests
}

test('游客从展示首页进入工作台和简历库，访问求职跟进后可后退并继续创建', async ({
  page,
}) => {
  const requests = watchGuestRequests(page)

  await page.goto('/')

  await page
    .getByRole('banner')
    .getByRole('link', { name: '进入工作台' })
    .click()

  await expect(page).toHaveURL('/workspace')

  await expect(page.getByRole('button', { name: '从示例开始' })).toBeEnabled()

  await page.getByRole('link', { name: '我的简历' }).click()
  await expect(page).toHaveURL('/resume')
  await expect(page.getByRole('button', { name: '导入旧简历' })).toBeVisible()
  await page.getByRole('link', { name: '求职跟进' }).click()
  await expect(page).toHaveURL('/tracker')

  await expect(page.getByRole('heading', { name: '求职跟进' })).toBeVisible()

  await page.goBack()
  await expect(page).toHaveURL('/resume')

  await page.getByRole('button', { name: '导入旧简历' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  expect(requests).toEqual([])
})

test('游客直达带岗位的历史版本，登录入口保留完整目标地址', async ({ page }) => {
  const requests = watchGuestRequests(page)
  const destination = `/history?jobId=${jobId}`

  await page.goto(destination)
  await page.getByRole('link', { name: '登录查看版本' }).click()

  await expect(page).toHaveURL(
    `/login?redirect=${encodeURIComponent(destination)}`,
  )

  expect(requests).toEqual([])
})

test('六个账户页面向访客说明用途，登录后保留原路径、参数和锚点', async ({
  page,
}) => {
  const requests = watchGuestRequests(page)

  await page.setViewportSize({ width: 320, height: 568 })
  await page.emulateMedia({ reducedMotion: 'reduce' })

  for (const [path, title, action] of [
    ['experience', '职业档案', '登录整理档案'],
    ['share', '分享管理', '登录管理链接'],
    ['tracker', '求职跟进', '登录查看进度'],
    ['history', '历史版本', '登录查看版本'],
    ['optimize', '简历优化', '登录检查简历'],
    ['assistant', 'AI 助手', '登录开始对话'],
  ] as const) {
    const target = `/${path}?from=workspace#detail`

    await page.goto(target)

    await expect(
      page.getByRole('heading', { name: title, level: 1 }),
    ).toBeVisible()

    const link = page.getByRole('link', { name: action })

    await expect(link).toBeInViewport()

    await expect(link).toHaveAttribute(
      'href',
      `/login?redirect=${encodeURIComponent(target)}`,
    )

    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(320)
  }

  expect(requests).toEqual([])
})

for (const path of ['/resume', '/resume/']) {
  test(
    path + ' 直达时先核对岗位，拒绝后重试成功才读取列表和统计',
    async ({ page }) => {
      await signIn(page)

      let allowed = false
      // 开发模式会重挂载页面，这里只核对两类请求是否越过岗位门禁。
      const reads = new Set<string>()

      await page.route(api + '/rest/v1/company?*', (route) => {
        const params = new URL(route.request().url()).searchParams

        expect(params.get('id')).toBe('eq.' + jobId)
        expect(params.get('user_id')).toBe('eq.' + ownerId)

        if (!allowed)
          return route.fulfill({
            status: 403,
            json: { message: '无权访问岗位' },
          })

        return route.fulfill({
          json: {
            id: jobId,
            user_id: ownerId,
            company: '青山科技',
            position: '前端开发',
            resume_id: null,
            resume: null,
          },
        })
      })

      await page.route(api + '/rest/v1/resume_config?*', (route) => {
        reads.add('列表')

        return route.fulfill({ json: [] })
      })

      await page.route(
        api + '/rest/v1/rpc/get_resume_library_counts',
        (route) => {
          reads.add('统计')

          return route.fulfill({
            json: {
              all: 0,
              roots: 0,
              variants: 0,
              readyVariants: 0,
              pending: 0,
            },
          })
        },
      )

      await page.goto(`${path}?jobId=${jobId}`)

      await expect(page.getByRole('alert')).toContainText('无权访问岗位')

      expect(reads.size).toBe(0)

      allowed = true
      await page.getByRole('button', { name: '重试' }).click()
      await expect(page.getByText('青山科技 · 前端开发')).toBeVisible()

      await expect(
        page.getByRole('button', { name: '导入旧简历' }),
      ).toBeVisible()

      await expect(
        page.getByRole('searchbox', { name: '按名称或描述搜索简历' }),
      ).toHaveCount(0)

      expect(reads).toEqual(new Set(['列表', '统计']))
    },
  )
}

test('公开分享直达使用匿名密码验证，不加载私有编辑器', async ({ page }) => {
  const requests = watchGuestRequests(page)
  const editor: string[] = []

  page.on('request', (request) => {
    const { pathname } = new URL(request.url())

    if (
      pathname.startsWith('/src/pages/resume/editor/') ||
      (pathname.includes('automerge') && pathname.includes('.wasm'))
    )
      editor.push(pathname)
  })

  await page.route(api + '/functions/v1/resume-share*', (route) => {
    const { token, password } = route.request().postDataJSON()

    expect(token).toBe('public-route')

    return route.fulfill({
      json: {
        needPassword: true,
        error: password ? 'wrong_password' : undefined,
      },
    })
  })

  await page.goto('/share/view/public-route')
  await page.getByLabel('访问密码').fill('测试密码')
  await page.getByRole('button', { name: '查看简历' }).click()
  await expect(page.getByRole('alert')).toContainText('密码错误')
  expect(requests).toEqual([])
  expect(editor).toEqual([])
})

test('根路径的重置邮件回调保留凭据和返回目标，失效时可以重新申请', async ({
  page,
}) => {
  const requests = watchGuestRequests(page)
  const verification: unknown[] = []
  let finish!: () => void

  const pending = new Promise<void>((resolve) => {
    finish = resolve
  })

  await page.route(api + '/auth/v1/verify*', async (route) => {
    verification.push(route.request().postDataJSON())
    await pending

    return route.fulfill({ status: 403, json: { message: '已过期' } })
  })

  await page.goto('/?redirect=%2Fhistory#type=recovery&token_hash=expired')
  await expect.poll(() => verification.length).toBe(1)

  await expect(
    page.getByRole('status').filter({ hasText: '设置新密码' }),
  ).toBeVisible()

  await expect(page.locator('[data-slot=skeleton]')).toHaveCount(3)
  finish()
  await expect(page).toHaveURL('/reset-password?redirect=%2Fhistory')
  await expect(page.getByRole('alert')).toContainText('已过期')

  expect(verification).toEqual([
    expect.objectContaining({ token_hash: 'expired', type: 'recovery' }),
  ])

  await page.getByRole('link', { name: '重新申请重置邮件' }).click()
  await expect(page).toHaveURL('/forgot-password?redirect=%2Fhistory')
  expect(requests).toEqual([])
})

test('工作台页头分隔线在收起侧栏和手机上均与导航按钮居中对齐', async ({
  page,
}) => {
  await signIn(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/workspace')

  const trigger = page.getByRole('button', { name: '切换导航栏' })

  const line = page.locator(
    'header [data-slot=separator][data-orientation=vertical]',
  )

  const check = async () => {
    await expect(line).toBeVisible()

    const rect = await line.boundingBox()
    const button = await trigger.boundingBox()

    expect(rect?.width).toBe(1)
    expect(rect?.height).toBe(16)

    expect(rect!.y + rect!.height / 2).toBeCloseTo(
      button!.y + button!.height / 2,
      0,
    )
  }

  await check()
  await trigger.click()

  await expect(
    page.locator('[data-slot=sidebar][data-state=collapsed]'),
  ).toBeAttached()

  await check()
  await page.setViewportSize({ width: 390, height: 820 })
  await check()
})
