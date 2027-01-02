import { expect, test } from '../../support/playwright/test'
import { ownerId } from '../../support/playwright/auth'
import { setupNetwork } from '../../support/playwright/network'

const api = 'https://p0.invalid/auth/v1'
const email = 'resume@example.com'
const password = 'example-only'
const query = '?redirect=%2Fresume'

test.beforeEach(async ({ page, baseURL }) => {
  await setupNetwork(page, baseURL)

  await page.setViewportSize({ width: 375, height: 755 })
})

test('登录可切换密码显示，键盘提交失败保留输入，重试成功回到简历库', async ({
  page,
}) => {
  let attempts = 0

  await page.route(api + '/token?*', (route) => {
    attempts++

    if (attempts === 1)
      return route.fulfill({
        status: 400,
        json: {
          code: 400,
          error_code: 'invalid_credentials',
          msg: 'Invalid login credentials',
        },
      })

    return route.fulfill({
      json: {
        access_token: 'p0.access.token',
        refresh_token: 'p0-refresh',
        token_type: 'bearer',
        expires_in: 3600,
        user: {
          id: ownerId,
          aud: 'authenticated',
          email,
          app_metadata: {},
          user_metadata: {},
        },
      },
    })
  })

  await page.goto('/login' + query)

  const recovery = page.getByRole('link', { name: '忘记密码？' })

  await expect(recovery).toBeVisible()
  expect((await recovery.boundingBox())?.height).toBeGreaterThanOrEqual(30)
  await page.getByLabel('邮箱', { exact: true }).fill(email)

  const input = page.getByLabel('密码', { exact: true })

  await expect(input).toHaveAttribute('autocomplete', 'current-password')

  const face = page.locator('svg[data-eyes]')

  await input.fill(password)
  await expect(face).toHaveAttribute('data-eyes', 'covered')
  await page.getByRole('button', { name: '显示密码' }).click()
  await expect(input).toHaveAttribute('type', 'text')
  await expect(face).toHaveAttribute('data-eyes', 'peeking')
  await expect(input).toHaveValue(password)
  await page.getByRole('button', { name: '隐藏密码' }).click()
  await expect(input).toHaveAttribute('type', 'password')
  await expect(face).toHaveAttribute('data-eyes', 'covered')
  expect(attempts).toBe(0)
  await input.press('Enter')
  await expect(page.getByRole('alert')).toContainText('邮箱或密码不正确')
  await expect(input).toHaveValue(password)
  await input.press('Enter')
  await expect(page).toHaveURL('/resume')
  expect(attempts).toBe(2)
})

test('短屏注册先核对密码，验证邮件链接与返回登录保留原目标', async ({
  page,
  baseURL,
}) => {
  await page.setViewportSize({ width: 320, height: 520 })
  await page.emulateMedia({ reducedMotion: 'reduce' })

  let redirect: string | null = null

  await page.route(api + '/signup*', (route) => {
    redirect = new URL(route.request().url()).searchParams.get('redirect_to')

    return route.fulfill({
      json: { id: ownerId, email, aud: 'authenticated', identities: [] },
    })
  })

  await page.goto('/login' + query)
  await page.getByRole('link', { name: '注册账号' }).click()
  await expect(page).toHaveURL('/sign-up' + query)
  await expect(page.getByLabel('确认密码', { exact: true })).toBeVisible()
  await page.getByLabel('邮箱', { exact: true }).fill(email)

  const input = page.getByLabel('密码', { exact: true })
  const confirm = page.getByLabel('确认密码', { exact: true })

  await expect(input).toHaveAttribute('autocomplete', 'new-password')
  await expect(input).toHaveAttribute('minlength', '6')
  await input.fill(password)

  const face = page.locator('svg[data-eyes]')

  await confirm.fill(password + 'a')
  await page.getByRole('button', { name: '显示确认密码' }).press('Enter')
  await expect(face).toHaveAttribute('data-eyes', 'peeking')
  await expect(input).toHaveAttribute('type', 'password')
  await expect(confirm).toHaveAttribute('type', 'text')
  await input.focus()
  await expect(face).toHaveAttribute('data-eyes', 'covered')
  await confirm.focus()
  await expect(face).toHaveAttribute('data-eyes', 'peeking')
  await page.getByRole('button', { name: '隐藏确认密码' }).press('Enter')
  await expect(face).toHaveAttribute('data-eyes', 'covered')
  await confirm.press('Enter')
  await expect(page.getByRole('alert')).toHaveText('两次输入的密码不匹配')
  expect(redirect).toBeNull()
  await confirm.fill(password)
  await page.getByRole('button', { name: '注册', exact: true }).click()
  await expect(page.getByRole('heading', { name: '验证邮箱' })).toBeVisible()
  expect(redirect).toBe(baseURL + '/login' + query)
  await page.getByRole('link', { name: '返回登录' }).click()
  await expect(page).toHaveURL('/login' + query)
})

test('找回密码提交期间不能重复发送，完成后可改邮箱，保留回跳地址', async ({
  page,
  baseURL,
}) => {
  let resolve!: () => void

  const pending = new Promise<void>((done) => {
    resolve = done
  })

  let target: string | null = null

  await page.route(api + '/recover*', async (route) => {
    target = new URL(route.request().url()).searchParams.get('redirect_to')
    await pending
    await route.fulfill({ json: {} })
  })

  await page.goto('/login' + query)
  await page.getByRole('link', { name: '忘记密码？' }).click()
  await expect(page).toHaveURL('/forgot-password' + query)

  const input = page
    .locator('form')
    .filter({ has: page.getByRole('heading', { name: '找回密码' }) })
    .getByLabel('邮箱', { exact: true })

  await input.fill(email)
  await input.press('Enter')

  try {
    await expect(page.locator('button[type=submit]')).toBeDisabled()
    await expect(input).toBeDisabled()
  } finally {
    resolve()
  }

  await expect(page.getByRole('heading', { name: '请查收邮件' })).toBeVisible()
  await expect(page.getByText(email, { exact: true })).toBeVisible()
  expect(target).toBe(baseURL + '/reset-password' + query)
  await page.getByRole('button', { name: '修改邮箱' }).click()
  await expect(input).toHaveValue(email)
  await page.getByRole('link', { name: '返回登录' }).click()
  await expect(page).toHaveURL('/login' + query)
})
