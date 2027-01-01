import {
  expect,
  test,
  type Page,
  type Route,
} from '../../../support/playwright/test'
import { ownerId, signIn } from '../../../support/playwright/auth'
import { setupNetwork } from '../../../support/playwright/network'

const rest = 'https://p0.invalid/rest/v1'
const firstId = '00000000-0000-4000-8000-000000000012'
const secondId = '00000000-0000-4000-8000-000000000013'

test.beforeEach(async ({ page, baseURL }) => {
  const login = await signIn(page)

  await setupNetwork(page, baseURL)
  await page.goto('/tests/browser/fixtures/options/options.html')
  await login.dispose()
  await page.waitForFunction(() => Boolean(window.optionCheck))
})

test('默认顺序各自读取，搜索和翻页共享请求，保存后重新读取当前候选', async ({
  page,
}) => {
  const reads: unknown[] = []
  const recent: URLSearchParams[] = []
  const writes: unknown[] = []

  const rows = Array.from({ length: 21 }, (_, index) => ({
    resume_id: index ? crypto.randomUUID() : firstId,
    display_name: '开发岗位' + (index + 1),
  }))

  await page.route(rest + '/resume_config?*', (route) => {
    const params = new URL(route.request().url()).searchParams

    if (route.request().method() === 'PATCH') {
      const body = route.request().postDataJSON()

      expect(params.get('resume_id')).toBe('eq.' + firstId)
      expect(params.get('display_name')).toBe('eq.开发岗位1')
      writes.push(body)
      rows[0].display_name = body.display_name

      return route.fulfill({
        json: [
          { ...body, description: null, updated_at: '2026-12-14T00:00:00Z' },
        ],
      })
    }

    recent.push(params)

    return route.fulfill({
      json: [{ resume_id: secondId, display_name: '最新简历' }],
    })
  })

  await page.route(rest + '/rpc/get_share_resume_options', (route) => {
    const params = route.request().postDataJSON()

    reads.push(params)

    return route.fulfill({
      json: params.p_keyword
        ? rows.slice(params.p_offset)
        : [{ resume_id: firstId, display_name: '按名称排序的首项' }],
    })
  })

  await page.evaluate(() => window.optionCheck.show())

  const share = page.getByRole('region', { name: '分享' })
  const tracker = page.getByRole('region', { name: '求职跟进' })
  const options = share.getByRole('option')
  const items = tracker.getByRole('listitem')

  await expect(options).toHaveText(['按名称排序的首项'])
  await expect(items).toHaveText(['最新简历'])

  expect(recent.map((params) => Object.fromEntries(params))).toEqual([
    {
      select: 'resume_id,display_name',
      user_id: 'eq.' + ownerId,
      order: 'created_at.desc,id.desc',
      offset: '0',
      limit: '21',
    },
  ])

  await share.getByPlaceholder('搜索简历').fill(' 开发 ')
  await tracker.getByRole('textbox').fill('开发')
  await expect(options).toHaveCount(20)
  await expect(items).toHaveCount(20)

  await tracker.getByRole('button', { name: '下一页' }).click()
  await expect(items).toHaveText(['开发岗位21'])
  await expect(options).toHaveCount(20)
  await share.getByRole('button', { name: '下一页' }).click()
  await expect(options).toHaveText(['开发岗位21'])

  for (const region of [share, tracker]) {
    await region.getByRole('button', { name: '上一页' }).click()
  }

  await expect(options.first()).toHaveText('开发岗位1')
  await expect(items.first()).toHaveText('开发岗位1')

  expect(reads).toEqual([
    { p_keyword: '', p_offset: 0 },
    { p_keyword: '开发', p_offset: 0 },
    { p_keyword: '开发', p_offset: 20 },
  ])

  await page.evaluate(
    (id) =>
      window.optionCheck.updateResumeLibraryMeta(
        id,
        {
          display_name: '开发岗位修订稿',
        },
        { display_name: '开发岗位1' },
      ),
    firstId,
  )

  await expect(options.first()).toHaveText('开发岗位修订稿')
  await expect(items.first()).toHaveText('开发岗位修订稿')

  expect(writes).toEqual([{ display_name: '开发岗位修订稿' }])
  expect(recent).toHaveLength(1)
  expect(reads.slice(3)).toEqual([{ p_keyword: '开发', p_offset: 0 }])
})

async function holdVersions(page: Page) {
  const calls: Route[] = []

  await page.route(rest + '/rpc/get_share_version_options', (route) => {
    calls.push(route)
  })

  return {
    calls,
    async next(count: number, id = firstId) {
      await expect.poll(() => calls.length).toBe(count)

      const route = calls[count - 1]

      expect(route.request().postDataJSON()).toEqual({
        p_resume_id: id,
        p_keyword: '',
        p_offset: 0,
      })

      return route
    },
  }
}

async function sendVersion(route: Route, name: string) {
  await route.fulfill({
    json: [
      {
        id: 12,
        version_no: 3,
        version_name: name,
        milestone_name: null,
        created_at: '2026-12-14T00:00:00Z',
      },
    ],
  })
}

async function releaseLate(page: Page, route: Route) {
  const done = page.waitForEvent(
    'requestfinished',
    (request) => request === route.request(),
  )

  await sendVersion(route, '迟到的旧版本')
  await done

  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  )
}

function showVersions(page: Page, id = firstId) {
  return page.evaluate((target) => window.optionCheck.show(target), id)
}

test('分享版本选择器接续跟进的在途请求，分享端重试后两边都恢复', async ({
  page,
}) => {
  const { calls, next } = await holdVersions(page)

  await showVersions(page)

  const initial = await next(1)
  const trigger = page.getByRole('combobox', { name: /分享版本/ })
  const dialog = page.getByRole('dialog')

  await trigger.click()
  await expect(page.getByPlaceholder('搜索版本')).toBeVisible()
  await initial.fulfill({ status: 400, json: { message: '版本读取失败' } })
  await expect(dialog.getByRole('alert')).toContainText('历史版本加载失败')
  await dialog.getByRole('button', { name: '重试' }).click()
  await sendVersion(await next(2), '正式投递')
  await page.getByRole('option', { name: /正式投递/ }).click()

  await expect(trigger).toHaveAccessibleName(
    '分享版本：固定版本 · V3 · 正式投递',
  )

  const item = page.getByRole('listitem')

  await expect(item).toHaveText('V3 · 正式投递')
  await expect(item).toHaveAttribute('data-value', '12')
  await trigger.click()
  await expect(page.getByRole('option', { name: /正式投递/ })).toBeVisible()
  expect(calls).toHaveLength(2)
})

test('定向失效后只重读目标版本，早先的响应不能覆盖新页', async ({ page }) => {
  const { calls, next } = await holdVersions(page)
  const item = page.getByRole('listitem')

  await showVersions(page)

  const old = await next(1)

  await showVersions(page, secondId)
  await sendVersion(await next(2, secondId), '第二份简历')
  await expect(item).toHaveText('V3 · 第二份简历')
  await showVersions(page)
  await expect(page.getByRole('list')).toHaveAttribute('aria-busy', 'true')

  await page.evaluate(
    (id) => window.optionCheck.invalidateVersionPages(id),
    firstId,
  )

  await sendVersion(await next(3), '最新内容')
  await expect(item).toHaveText('V3 · 最新内容')
  await releaseLate(page, old)
  await expect(item).toHaveText('V3 · 最新内容')

  await showVersions(page, secondId)
  await expect(item).toHaveText('V3 · 第二份简历')
  expect(calls).toHaveLength(3)
})

async function switchAccount(page: Page, id: string, token: string) {
  await page.evaluate(
    ({ id, token }) => {
      const key = 'sb-p0-auth-token'
      const session = JSON.parse(localStorage.getItem(key)!)

      session.user.id = id
      session.access_token = token
      localStorage.setItem(key, JSON.stringify(session))
    },
    { id, token },
  )

  await page.reload()
  await page.waitForFunction(() => Boolean(window.optionCheck))
  await showVersions(page)
}

test('账户 A → B → A 整页重载后按当前身份重新读取相同目标', async ({
  page,
}) => {
  const { calls, next } = await holdVersions(page)
  const item = page.getByRole('listitem')

  await showVersions(page)
  await sendVersion(await next(1), '甲的旧版本')
  await expect(item).toHaveText('V3 · 甲的旧版本')

  await switchAccount(page, crypto.randomUUID(), 'p1.b.token')
  await expect(item).toHaveCount(0)
  await sendVersion(await next(2), '乙的版本')
  await expect(item).toHaveText('V3 · 乙的版本')
  await switchAccount(page, ownerId, 'p1.a.token')

  const fresh = await next(3)

  await expect(item).toHaveCount(0)
  await sendVersion(fresh, '甲重新登录')
  await expect(item).toHaveText('V3 · 甲重新登录')

  const auth = await Promise.all(
    calls.map((route) => route.request().headerValue('authorization')),
  )

  expect(auth).toEqual([
    'Bearer p0.access.token',
    'Bearer p1.b.token',
    'Bearer p1.a.token',
  ])
})
