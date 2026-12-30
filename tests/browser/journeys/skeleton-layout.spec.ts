import {
  expect,
  test,
  type Locator,
  type Page,
} from '../../support/playwright/test'
import { buildResumeSnapshot } from '@/modules/resume/domain/history/build-snapshot'
import { definition } from '../../support/playwright/template'
import { setupNetwork } from '../../support/playwright/network'
import { api, prepareWorkspace } from '../tracker/tracker-workspace-data'
import { signIn } from '../../support/playwright/auth'

async function hold(page: Page, pattern: string) {
  let release!: () => void

  const pending = new Promise<void>((resolve) => {
    release = resolve
  })

  await page.route(pattern, async (route) => {
    await pending
    await route.fallback()
  })

  return release
}

async function openShell(page: Page, path: string) {
  const release = await hold(
    page,
    '**/src/app/layout/workspace/dashboard-shell.tsx*',
  )

  await page.goto(path, { waitUntil: 'commit' })

  const heading = page.locator('[data-opening-scroll] h1').first()

  await expect(heading).toBeVisible()

  // 分包被拦截时 WebKit 会等到页面加载完成才兑现 fonts.ready。
  await heading.evaluate(async (node) => {
    const { fontSize, fontWeight, fontFamily } = getComputedStyle(node)

    await document.fonts.load(
      `${fontWeight} ${fontSize} ${fontFamily}`,
      node.textContent ?? '',
    )
  })

  return release
}

async function bounds(locator: Locator) {
  return locator.evaluateAll((nodes) =>
    nodes.map((node) => {
      const { x, y, width, height } = node.getBoundingClientRect()

      return [x, y, width, height].map(Math.round)
    }),
  )
}

test.beforeEach(async ({ page, baseURL }) => {
  await setupNetwork(page, baseURL)
  await page.routeWebSocket('**/*', () => {})
  await page.emulateMedia({ reducedMotion: 'reduce' })
})

for (const [width, height] of [
  [320, 500],
  [390, 844],
  [1440, 900],
]) {
  test('公开阅读加载前后工具栏和纸张上沿对齐 · ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height })

    const snapshot = buildResumeSnapshot({
      basics: { name: '测试读者' },
      templateBinding: {
        source: 'official',
        templateId: definition.templateId,
        templateVersion: definition.version,
      },
    })

    const pattern = '**/functions/v1/resume-share*'

    await page.route(pattern, (route) =>
      route.fulfill({
        json: {
          snapshot,
          source_kind: 'history',
          template_manifest: {
            schemaVersion: 3,
            templateId: definition.templateId,
            templateVersion: definition.version,
            definition,
            assets: [],
          },
        },
      }),
    )

    const release = await hold(page, pattern)

    await page.goto('/share/view/test-layout', { waitUntil: 'commit' })

    const heading = page.locator('header')
    const paper = page.locator('header + div > div').first()

    // commit 只表示收到 HTML。冷启动时要先等阅读页挂载，再计时核对布局。
    const skeleton = page
      .getByRole('status')
      .filter({ hasText: '正在加载简历' })

    await expect(skeleton.first()).toBeVisible({ timeout: 20_000 })

    // 路由骨架交接时节点可能被隐藏。两处都可测量时在同一帧读取。
    const visible = heading.or(paper).filter({ visible: true })
    let loading: number[][] = []

    await expect
      .poll(async () => {
        loading = await bounds(visible)

        return (
          loading.length === 2 && loading.every(([, , w, h]) => w > 0 && h > 0)
        )
      })
      .toBe(true)

    const [before, sheet] = loading

    release()

    const zoom = page.getByRole('group', { name: '阅读缩放' })

    await expect(zoom).toBeVisible()
    await expect(zoom.locator('.lucide-zoom-in')).toHaveCount(1)

    const sheetRegion = page
      .getByRole('main', { name: '简历阅读区' })
      .locator('> div')
      .first()

    await expect(sheetRegion).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    expect(await bounds(heading)).toEqual([before])

    const [after] = await bounds(sheetRegion)

    expect(after.slice(0, 3)).toEqual(sheet.slice(0, 3))
  })

  test('账户页的标题和每个输入框对齐 · ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height })

    for (const route of ['login', 'sign-up', 'forgot-password']) {
      const release = await openShell(page, '/' + route)
      const heading = page.locator('h1')
      const before = await bounds(heading)

      const fields = await bounds(
        page.locator('[data-slot=field] [data-slot=skeleton]'),
      )

      release()
      await expect(page.locator('[data-route-viewport] form')).toBeVisible()
      await page.evaluate(() => document.fonts.ready)
      expect(await bounds(heading), route).toEqual(before)

      expect(fields, route).toHaveLength(
        route === 'sign-up' ? 3 : route === 'login' ? 2 : 1,
      )

      expect(
        await bounds(page.locator('form [data-slot=input-group]')),
        route,
      ).toEqual(fields)
    }
  })

  test(
    '简历库在外壳、列表、卡片就绪时不换列或改变行距 · ' + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height })
      await signIn(page)

      if (width === 1440)
        await page.addInitScript(() =>
          localStorage.setItem('sidebarOpen', 'false'),
        )

      const rows = Array.from({ length: 6 }, (_, index) => ({
        resume_id: '00000000-0000-4000-8000-00000000001' + index,
        display_name: '测试简历' + index,
        type: 'default',
        created_at: '2026-11-01T00:00:00Z',
        updated_at: '2026-12-15T00:00:00Z',
        template_binding: {
          source: 'official',
          templateId: 'default',
          templateVersion: 3,
        },
      }))

      await page.route('**/rest/v1/rpc/get_resume_library_counts', (r) =>
        r.fulfill({
          json: {
            all: rows.length,
            roots: rows.length,
            variants: 0,
            readyVariants: 0,
            pending: 0,
          },
        }),
      )

      await page.route('**/rest/v1/resume_config?*', (r) => {
        const id = new URL(r.request().url()).searchParams
          .get('resume_id')
          ?.slice(3)

        return r.fulfill({
          json: id ? rows.filter((row) => row.resume_id === id) : rows,
        })
      })

      const data = await hold(page, '**/rest/v1/resume_config?*')
      const release = await openShell(page, '/resume')
      const cards = page.locator('.resume-gallery .resume-cover')
      const before = await bounds(cards)
      const heading = await bounds(page.locator('h1'))

      expect(before).toHaveLength(rows.length)
      release()

      await expect(
        page.locator('[data-route-viewport] .resume-cover').first(),
      ).toBeVisible()

      expect(await bounds(cards)).toEqual(before)
      data()
      await expect(page.locator('[data-resume-row]')).toHaveCount(rows.length)
      await page.evaluate(() => document.fonts.ready)
      expect(await bounds(page.locator('h1'))).toEqual(heading)
      expect(await bounds(cards)).toEqual(before)

      await expect(
        page.getByRole('button', { name: '多选', exact: true }),
      ).toBeEnabled()
    },
  )
}

test('求职跟进从路由占位到看板就绪，页头、视图切换和工具栏不移动', async ({
  page,
}) => {
  await signIn(page)
  await page.setViewportSize({ width: 1440, height: 900 })

  await page.route(api + 'get_app_github_stars', (r) =>
    r.fulfill({ json: null }),
  )

  await prepareWorkspace(page)

  const releaseJobs = await hold(page, api + 'get_tracker_job_page')
  const releaseShell = await openShell(page, '/tracker')

  const positions = () =>
    bounds(
      page.locator(
        'h1,header [data-slot=tabs-list],main[aria-label="职位工作区"]',
      ),
    )

  const opening = await positions()

  expect(opening).toHaveLength(3)
  releaseShell()

  const search = page.getByRole('searchbox', { name: '搜索职位' })

  await expect(search).toBeVisible()
  await expect.poll(positions).toEqual(opening)
  releaseJobs()
  await expect(page.getByRole('region', { name: '职位看板' })).toBeVisible()
  await expect.poll(positions).toEqual(opening)
})
