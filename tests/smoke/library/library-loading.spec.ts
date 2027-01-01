import { expect, test } from '@playwright/test'
import { setupNetwork } from '../../support/playwright/network'
import { signIn } from '../../support/playwright/auth'

test.beforeEach(async ({ page, baseURL }) => {
  await setupNetwork(page, baseURL)
  await signIn(page)
  await page.routeWebSocket('**/*', () => {})

  const resume = {
    resume_id: '00000000-0000-4000-8000-000000000010',
    display_name: '列表验收',
    type: 'default',
    created_at: '2026-11-01T00:00:00Z',
    updated_at: '2026-12-15T00:00:00Z',
    template_binding: {
      source: 'official',
      templateId: 'default',
      templateVersion: 3,
    },
  }

  await page.route('**/rest/v1/rpc/get_resume_library_counts', (r) =>
    r.fulfill({
      json: {
        all: 1,
        roots: 1,
        variants: 0,
        readyVariants: 0,
        pending: 0,
      },
    }),
  )

  await page.route('**/rest/v1/resume_config?*', (r) =>
    r.fulfill({ json: [{ ...resume, basics: { name: '示例用户' } }] }),
  )
})

test('菜单分包慢到时卡片仍可用，取消不抢焦点，再按一次能打开', async ({
  page,
}) => {
  let release!: () => void

  const pending = new Promise<void>((resolve) => {
    release = resolve
  })

  await page.route('**/assets/card-menu-*.js', async (route) => {
    await pending
    await route.continue()
  })

  const trigger = page.getByRole('button', { name: '简历更多操作' })
  const edit = page.locator('[data-resume-edit-trigger]')

  try {
    await page.goto('/resume', { waitUntil: 'domcontentloaded' })
    await expect(edit).toBeEnabled()
    await trigger.press('Enter')
    await expect(trigger).toHaveAttribute('aria-busy', 'true')
    await trigger.press('Escape')
    await expect(trigger).toBeFocused()
    await expect(trigger).toHaveAttribute('aria-busy', 'false')
    await trigger.press('ArrowDown')
    await expect(trigger).toHaveAttribute('aria-busy', 'true')
  } finally {
    release()
  }

  await expect(page.getByRole('menuitem', { name: '继续编辑' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
  await edit.click()
  await expect(page).toHaveURL(/\/resume\/editor/)
})

test('卡片分包失败可从列表刷新，排版代码慢时先取模板', async ({ page }) => {
  let recovered = false
  let release!: () => void

  const pending = new Promise<void>((resolve) => {
    release = resolve
  })

  await page.route('**/assets/library-card-*.js*', (route) =>
    recovered ? route.continue() : route.fulfill({ status: 503, body: '' }),
  )

  let snapshotRecovered = false

  await page.route('**/assets/prepare-snapshot-*.js*', (route) =>
    snapshotRecovered
      ? route.continue()
      : route.fulfill({ status: 503, body: '' }),
  )

  let loading = false

  await page.route('**/assets/canonical-paged-document-*.js', async (route) => {
    loading = true
    await pending
    await route.continue()
  })

  let templates = 0

  page.on('request', (request) => {
    if (request.url().includes('/official_resume_template_versions?'))
      templates++
  })

  try {
    await page.goto('/resume', { waitUntil: 'domcontentloaded' })
    await expect(page.getByText('暂时无法加载简历列表')).toBeVisible()
    await expect(page.getByRole('button', { name: /创建简历/ })).toBeEnabled()

    recovered = true
    await page.getByRole('button', { name: '刷新页面', exact: true }).click()
    await expect(page.locator('[data-resume-row]')).toHaveCount(1)
    await expect.poll(() => loading).toBe(true)
    await expect(page.getByText('预览暂时不可用')).toBeVisible()

    snapshotRecovered = true
    await page.getByRole('button', { name: '刷新页面', exact: true }).click()
    await expect.poll(() => templates).toBe(1)
  } finally {
    release()
  }

  await expect(page.locator('[data-resume-preview-state=ready]')).toBeVisible()
  expect(templates).toBe(1)
})

test('操作弹窗脚本失败时仍能使用列表，刷新后可打开预览', async ({ page }) => {
  let blocked = true

  await page.route('**/assets/library-dialogs-*.js*', (route) =>
    blocked ? route.fulfill({ status: 503, body: '' }) : route.continue(),
  )

  await page.goto('/resume')
  await expect(page.locator('[data-resume-edit-trigger]')).toBeEnabled()

  const preview = page.getByRole('button', { name: '放大预览列表验收' })

  await preview.press('Enter')

  const failed = page
    .getByRole('alert')
    .filter({ hasText: '暂时无法打开「放大预览」' })

  await expect(failed).toBeVisible()
  blocked = false
  await failed.getByRole('button', { name: '刷新页面' }).click()
  await preview.press('Enter')
  await expect(page.getByRole('dialog', { name: '列表验收' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await page.getByRole('button', { name: '简历更多操作' }).click()
  await page.getByRole('menuitem', { name: '编辑信息' }).click()

  await expect(
    page
      .getByRole('dialog', { name: '编辑简历信息' })
      .getByRole('textbox', { name: /简历名称/ }),
  ).toHaveValue('列表验收')

  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('编辑信息分包失败后刷新，重新打开后可复用预览分包', async ({ page }) => {
  let blocked = true
  let requests = 0

  await page.route('**/assets/library-dialogs-*.js*', (route) => {
    requests++

    return blocked ? route.fulfill({ status: 503, body: '' }) : route.continue()
  })

  await page.goto('/resume')
  await page.getByRole('button', { name: '简历更多操作' }).click()
  await page.getByRole('menuitem', { name: '编辑信息' }).click()

  const failed = page
    .getByRole('alert')
    .filter({ hasText: '暂时无法打开「编辑信息」' })

  await expect(failed).toBeVisible()
  blocked = false
  await failed.getByRole('button', { name: '刷新页面' }).click()
  await page.getByRole('button', { name: '简历更多操作' }).click()
  await page.getByRole('menuitem', { name: '编辑信息' }).click()

  const edit = page.getByRole('dialog', { name: '编辑简历信息' })

  await expect(edit.getByRole('textbox', { name: /简历名称/ })).toHaveValue(
    '列表验收',
  )

  const recovered = requests

  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByRole('button', { name: '放大预览列表验收' }).press('Enter')
  await expect(page.getByRole('dialog', { name: '列表验收' })).toBeVisible()
  expect(requests).toBe(recovered)
})

test('缩略图不加载简历字体，放大后按正文需要加载字形', async ({ page }) => {
  let release!: () => void

  const pending = new Promise<void>((resolve) => {
    release = resolve
  })

  await page.route('**/assets/canonical-paged-document-*.js', async (route) => {
    await pending
    await route.continue()
  })

  // WebKit 可能收到字体样式后仍在等待另一份样式表，模拟两者到达时间不同。
  await page.route(
    '**/assets/canonical-paged-document-*.css',
    async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 400))
      await route.continue()
    },
  )

  const fonts: string[] = []

  page.on('request', (request) => {
    if (
      request.url().includes('noto-sans-sc-') &&
      request.url().endsWith('.woff2')
    )
      fonts.push(request.url())
  })

  try {
    await page.goto('/resume', { waitUntil: 'domcontentloaded' })
    await expect(page.locator('[data-resume-edit-trigger]')).toBeEnabled()

    await expect(
      page.locator('[data-resume-preview-state=generating]'),
    ).toBeVisible()

    expect(fonts).toEqual([])
    await page.getByRole('button', { name: '放大预览列表验收' }).press('Enter')
    await expect(page.getByRole('dialog', { name: '列表验收' })).toBeVisible()
  } finally {
    release()
  }

  await expect.poll(() => fonts.length).toBeGreaterThan(0)

  const root = '[data-resume-preview-state=ready] [data-resume-runtime-root]'

  await expect(page.getByRole('dialog').locator(root).first()).toHaveCSS(
    'font-family',
    /Noto Sans SC/,
  )

  await expect(
    page.locator('[data-resume-row]').locator(root).first(),
  ).toHaveCSS('font-family', /system-ui/)

  expect(new Set(fonts).size).toBe(fonts.length)
})

const nativeCompression = Boolean(process.env.VERCEL_ENV)

for (const early of [false, true]) {
  const fallback = early && !nativeCompression
  const requestCount = fallback ? 2 : 1

  test(
    early
      ? '缩略图生成中点开简历复用排版脚本，按托管环境加载内核并处理副本失败'
      : '编辑器内核慢到时保留只读首张纸，权限和文档确认后才允许编辑',
    async ({ page }) => {
      let release!: () => void

      const pending = new Promise<void>((resolve) => {
        release = resolve
      })

      const binaries: string[] = []
      let releasePaper!: () => void

      const paper = new Promise<void>((resolve) => {
        releasePaper = resolve
      })

      let requests = 0

      if (early) {
        await page.route(
          '**/assets/canonical-paged-document-*.js',
          async (route) => {
            requests++
            await paper
            await route.continue()
          },
        )
      }

      await page.route(/\.wasm(\.gz\.bin)?$/, async (route) => {
        binaries.push(route.request().url())

        if (early && route.request().url().endsWith('.gz.bin'))
          return route.fulfill({ status: 503, body: '' })

        await pending
        await route.continue()
      })

      await page.route('**/rest/v1/rpc/get_automerge_snapshot?*', (r) =>
        r.fulfill({ json: [] }),
      )

      await page.route('**/rest/v1/rpc/save_resume_document', (r) =>
        r.fulfill({
          json: {
            resume_id: '00000000-0000-4000-8000-000000000010',
            display_name: '列表验收',
            description: null,
            type: 'default',
            updated_at: '2026-12-15T00:00:00Z',
          },
        }),
      )

      await page.route('**/functions/v1/resume-comments*', (r) =>
        r.fulfill({ json: { threads: [] } }),
      )

      const preview = page.locator('[data-editor-opening]')

      try {
        await page.goto('/resume', { waitUntil: 'domcontentloaded' })

        if (early) await expect.poll(() => requests).toBe(1)
        else
          await expect(
            page.locator('[data-resume-preview-state=ready]'),
          ).toContainText('示例用户')

        expect(binaries).toHaveLength(0)
        await page.locator('[data-resume-edit-trigger]').click()
        await expect.poll(() => binaries.length).toBe(requestCount)
        releasePaper()
        await expect(preview).toContainText('示例用户')
        await expect(preview.locator('[inert]')).toBeVisible()

        await expect(
          preview.locator('[data-resume-runtime-root]').first(),
        ).toHaveCSS('font-family', /Noto Sans SC/)

        await expect(page.locator('input[autocomplete=name]')).toHaveCount(0)

        if (early) expect(requests).toBe(1)
      } finally {
        releasePaper()
        release()
      }

      await expect(
        page.getByRole('button', { name: '编辑简历', exact: true }),
      ).toBeVisible()

      await expect(preview).toHaveCount(0)
      expect(binaries).toHaveLength(requestCount)

      if (fallback) expect(binaries[1]).toMatch(/\.wasm$/)

      expect(binaries[0]).toMatch(
        nativeCompression ? /\.wasm$/ : /\.wasm\.gz\.bin$/,
      )

      await page.getByRole('button', { name: '编辑简历', exact: true }).click()

      const name = page.locator('input[autocomplete=name]')

      await expect(name).toHaveValue('示例用户')
      await name.fill('本地验收')
      await expect(name).toHaveValue('本地验收')
    },
  )
}

test('手机慢列表按卡片合并骨架动效，减少动效时完全静止', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })

  let release!: () => void

  const pending = new Promise<void>((resolve) => {
    release = resolve
  })

  await page.route('**/rest/v1/resume_config?*', async (route) => {
    await pending
    await route.fallback()
  })

  try {
    await page.goto('/resume', { waitUntil: 'domcontentloaded' })

    const gallery = page.locator('[aria-label="正在加载简历列表"]').first()

    await expect(gallery).toBeVisible()

    const pulses = () =>
      gallery.evaluate((node) => {
        const active = node
          .getAnimations({ subtree: true })
          .filter(
            (a) => a instanceof CSSAnimation && a.animationName === 'pulse',
          )

        return { animations: active.length, cards: node.childElementCount }
      })

    await expect
      .poll(async () => {
        const { animations, cards } = await pulses()

        return cards > 0 && animations === cards
      })
      .toBe(true)

    await page.emulateMedia({ reducedMotion: 'reduce' })
    await expect.poll(async () => (await pulses()).animations).toBe(0)
  } finally {
    release()
  }

  await expect(
    page.getByRole('button', { name: '放大预览列表验收' }),
  ).toBeVisible()
})
