import { expect, test, type Page } from '../../support/playwright/test'
import { PDFDocument } from 'pdf-lib'
import { setupNetwork } from '../../support/playwright/network'
import { signIn } from '../../support/playwright/auth'

async function openCreation(page: Page, baseURL?: string) {
  await setupNetwork(page, baseURL)
  await signIn(page)

  const api = 'https://p0.invalid/rest/v1/'

  const items = ['前端开发', '前端开发', '产品设计'].map((name, index) => ({
    resume_id: '00000000-0000-4000-8000-00000000000' + (index + 2),
    display_name: name,
    description: ['春招', '社招', '设计师'][index],
    type: 'default',
    created_at: '2026-10-12T10:00:00Z',
    updated_at: '2026-10-1' + (5 - index) + 'T10:00:00Z',
    template_binding: null,
  }))

  await page.route(api + 'resume_config?*', (route) =>
    route.fulfill({ json: items }),
  )

  await page.route(api + 'rpc/get_resume_library_counts', (route) =>
    route.fulfill({
      json: { all: 3, roots: 3, variants: 0, readyVariants: 0, pending: 0 },
    }),
  )

  await page.route(api + 'rpc/get_app_github_stars', (route) =>
    route.fulfill({ json: null }),
  )

  await page.goto('/resume')
  await expect(page.locator('[data-resume-row]')).toHaveCount(3)

  const opener = page.getByRole('button', { name: '创建简历', exact: true })

  await opener.click()

  const dialog = page.getByRole('dialog', { name: '创建简历' })

  const button = (name: string) =>
    dialog.getByRole('button', { name, exact: true })

  await expect(dialog.getByText('按岗位改写')).toBeVisible()

  return { opener, dialog, button }
}

for (const width of [1280, 390]) {
  test(
    '创建方式、示例内容和岗位原稿选择 ' + width,
    async ({ page, baseURL }) => {
      await page.setViewportSize({ width, height: 820 })

      if (width === 390)
        await page.emulateMedia({
          reducedMotion: 'reduce',
          colorScheme: 'dark',
        })

      const { opener, dialog, button } = await openCreation(page, baseURL)

      const choices = [
        '导入旧简历',
        '从示例开始',
        '新建空白简历',
        '按岗位改写',
      ].map((name) => dialog.getByRole('button', { name: new RegExp(name) }))

      const columns = () =>
        Promise.all(
          choices.map((choice) =>
            choice.evaluate((el) => (el as HTMLElement).offsetLeft),
          ),
        )

      await expect
        .poll(async () => new Set(await columns()).size)
        .toBe(width === 390 ? 1 : 2)

      const [a, b, c, d] = await columns()

      expect(a).toBe(c)
      expect(b).toBe(d)
      await choices[1].focus()
      await page.keyboard.press('Enter')
      await expect(dialog.getByText('校园活动报名系统（示例）')).toBeVisible()
      await dialog.getByText('准备转岗').click()

      await expect(
        dialog.getByText('用户反馈处理流程改进（示例）'),
      ).toBeVisible()

      await button('返回').click()
      await choices[3].click()

      const search = dialog.getByRole('searchbox', { name: '搜索简历' })

      await search.fill('不匹配')
      await expect(dialog.getByText('未找到匹配的简历')).toBeVisible()
      await search.fill('前端')
      await expect(dialog.getByText('前端开发', { exact: true })).toHaveCount(2)
      await dialog.getByRole('button', { name: /前端开发.*社招/ }).click()

      const variant = page.getByRole('dialog', { name: '岗位定制' })

      await expect(variant.getByText('前端开发', { exact: true })).toBeVisible()

      const start = variant.getByRole('button', { name: '生成岗位版本' })

      await expect(start).toBeDisabled()

      await variant
        .getByLabel('目标岗位的职位描述')
        .fill(
          '熟悉 React 与 TypeScript，负责设计与交付后台系统，能独立完成需求分析和测试。',
        )

      await expect(start).toBeEnabled()
      await page.keyboard.press('Escape')
      await expect(variant).toHaveCount(0)
      await expect(opener).toBeFocused()
    },
  )
}

test('导入文字可切回文件，核对原文和修改内容后返回模板', async ({
  page,
  baseURL,
}) => {
  await page.setViewportSize({ width: 320, height: 640 })

  const { dialog, button } = await openCreation(page, baseURL)

  await dialog.getByRole('button', { name: /导入旧简历/ }).click()
  await button('粘贴文字').click()

  const text = dialog.getByRole('textbox', { name: '简历内容' })

  const sample =
    '林晓云\nlin@example.com\n工作经历\n青山科技 | 前端开发 | 2024.05 至今\n维护组件库'

  await text.fill(sample)
  await button('上传文件').click()
  await expect(button('选择文件')).toBeVisible()
  await button('粘贴文字').click()
  await expect(text).toHaveValue(sample)
  await button('导入').click()
  await expect(dialog.getByText('林晓云', { exact: true })).toBeVisible()
  await button('查看原文').click()

  await expect(
    dialog.locator('pre').filter({ hasText: 'lin@example.com' }),
  ).toBeVisible()

  await button('返回核对').click()
  await button('修改内容').click()
  await dialog.getByLabel('姓名', { exact: true }).fill('林小云')
  await button('完成修改').click()
  await expect(dialog.getByText('林小云', { exact: true })).toBeVisible()
  await button('选择模板').click()
  await expect(button('选择验收模板')).toBeVisible()
  await button('返回').click()
  await expect(dialog.getByText('林小云', { exact: true })).toBeVisible()
})

async function openBackup(page: Page, baseURL?: string) {
  const creation = await openCreation(page, baseURL)
  const { dialog } = creation
  const sent: string[] = []

  page.on('request', (request) => {
    if (request.url().includes('/functions/v1/resume-import'))
      sent.push(request.url())
  })

  await dialog.getByText('导入旧简历').click()
  await dialog.getByRole('checkbox', { name: '使用在线辅助识别' }).check()

  return { ...creation, sent }
}

async function validBackup(page: Page) {
  const json = await page.evaluate(async () => {
    const path = '/src/modules/resume/domain/history/build-snapshot.ts'

    const { buildResumeSnapshot } = (await import(
      path
    )) as typeof import('@/modules/resume/domain/history/build-snapshot')

    return JSON.stringify({
      format: 'gresume-v1',
      display_name: '本地还原',
      type: 'default',
      data: buildResumeSnapshot({
        templateBinding: {
          source: 'official',
          templateId: 'default',
          templateVersion: 3,
        },
      }),
    })
  })

  return {
    name: 'resume.JSON',
    mimeType: 'application/json',
    buffer: Buffer.from(json),
  }
}

test('开启辅助识别后拖入 JSON 也只在本机校验，错误文件可以重选', async ({
  page,
  baseURL,
}) => {
  const { dialog, button, sent } = await openBackup(page, baseURL)

  const zone = button('选择文件')

  const files = await page.evaluateHandle(() => {
    const data = new DataTransfer()

    data.items.add(new File(['{}'], '稿件.JSON', { type: 'application/json' }))

    return data
  })

  await zone.dispatchEvent('drop', { dataTransfer: files })
  await expect(dialog.getByText(/备份格式不正确/)).toBeVisible()
  await expect(dialog.locator('input[type=file]')).toHaveCount(1)
  await button('粘贴文字').click()
  await expect(dialog.getByText(/备份格式不正确/)).toHaveCount(0)
  expect(sent).toEqual([])
})

test('登录并开启在线辅助后，合法的 resume.JSON 仍只新增一份本地稿', async ({
  page,
  baseURL,
}) => {
  const { dialog, sent } = await openBackup(page, baseURL)

  // 保留同一个页面里的候选读取入口，避免重新进入简历库时顺带刷新缓存。
  const candidateIds = await page.evaluateHandle(async () => {
    const path = '/src/modules/resume/library/store/index.ts'

    const { default: library } = (await import(
      path
    )) as typeof import('@/modules/resume/library/store')

    return async () => {
      await library.getState().loadLibraryOptions()

      return library.getState().libraryOptions.map((item) => item.resume_id)
    }
  })

  const original = await candidateIds.evaluate((read) => read())

  expect(original).toHaveLength(3)

  await dialog
    .locator('input[type=file]')
    .setInputFiles(await validBackup(page))

  await expect(page).toHaveURL(/resume\/editor/)

  const rows = await page.evaluate(async () => {
    const path = '/src/modules/resume/adapters/indexeddb/storage/database.ts'

    const { getDB } = (await import(
      path
    )) as typeof import('@/modules/resume/adapters/indexeddb/storage/database')

    return (await getDB()).getAll('resumes')
  })

  expect(rows).toHaveLength(1)
  expect(rows[0].resume_id).toMatch(/^local-/)
  expect(rows[0].display_name).toBe('本地还原')

  const refreshed = await candidateIds.evaluate((read) => read())

  expect(refreshed.sort()).toEqual([...original, rows[0].resume_id].sort())
  expect(sent).toEqual([])
})

const interruptions = {
  missing: '备份已写入但读回为空，关窗即可看到唯一的本地副本',
  error: '备份已写入但读回抛错，关窗即可看到唯一的本地副本',
  cancel: '读取备份时取消，文件迟到也不新增副本',
  reopen: '备份写入后关窗重开，迟到回执只刷新列表，保留新弹窗',
  switch: '备份写入后切换账号再切回，迟到回执不改变当前会话',
}

type Interruption = keyof typeof interruptions

async function interruptRestore(page: Page, mode: Interruption) {
  return page.evaluateHandle(async (mode) => {
    const databasePath =
      '/src/modules/resume/adapters/indexeddb/storage/database.ts'

    const currentPath = '/src/modules/resume/store/current.ts'
    const libraryPath = '/src/modules/resume/library/store/index.ts'

    const { getDB } = (await import(
      databasePath
    )) as typeof import('@/modules/resume/adapters/indexeddb/storage/database')

    const { default: current } = (await import(
      currentPath
    )) as typeof import('@/modules/resume/store/current')

    const { default: library } = (await import(
      libraryPath
    )) as typeof import('@/modules/resume/library/store')

    const db = await getDB()
    const add = db.add.bind(db)
    const get = db.get.bind(db)
    let savedId: string | undefined
    let release!: () => void
    let paused = false

    const gate = new Promise<void>((resolve) => {
      release = resolve
    })

    const original =
      document.querySelector<HTMLElement>('[data-resume-row]')?.dataset
        .resumeRow

    if (original) current.getState().setCurrentResume(original, 'default')

    if (mode === 'cancel') {
      const text = File.prototype.text

      File.prototype.text = async function () {
        File.prototype.text = text

        const json = await text.call(this)

        paused = true
        await gate

        return json
      }
    }

    db.add = async (store, value, key) => {
      const id = await add(store, value, key)

      savedId = id
      db.add = add

      return id
    }

    // 只控制新副本的第一次读回，保留列表和卡片预览的真实读取。
    db.get = async (store, key) => {
      if (key !== savedId) return get(store, key)

      db.get = get

      const row = await get(store, key)

      if (mode === 'missing') return undefined
      if (mode === 'error') throw Error('模拟读回异常')

      paused = true
      await gate

      return row
    }

    return {
      paused: () => paused,
      revision: () => library.getState().libraryAuxiliaryRevision,
      release,
      summary: async () => ({
        ids: await db.getAllKeys('resumes'),
        savedId,
        original,
        current: current.getState().resumeId,
      }),
    }
  }, mode)
}

for (const mode of Object.keys(interruptions) as Interruption[]) {
  test(interruptions[mode], async ({ page, baseURL }) => {
    const { dialog, opener, button, sent } = await openBackup(page, baseURL)
    const restore = await interruptRestore(page, mode)

    await dialog
      .locator('input[type=file]')
      .setInputFiles(await validBackup(page))

    if (mode === 'missing' || mode === 'error') {
      await expect(dialog.getByRole('alert')).toBeVisible()
      await expect(dialog.getByRole('alert')).toContainText(/已保存.*简历库/)
    } else {
      await expect.poll(() => restore.evaluate((s) => s.paused())).toBe(true)

      if (mode === 'cancel') await button('取消').click()
      if (mode === 'reopen') {
        await page.keyboard.press('Escape')
        await expect(opener).toBeFocused()
        await opener.click()
        await expect(dialog.getByText('按岗位改写')).toBeVisible()
      }

      if (mode === 'switch') {
        const revisions = await page.evaluate(async () => {
          const path = '/src/modules/identity/store/index.ts'

          const { default: users } = (await import(
            path
          )) as typeof import('@/modules/identity/store')

          const { currentUser, setCurrentUser, accountRevision } =
            users.getState()

          if (!currentUser) throw Error('需要已登录的测试账号')

          setCurrentUser({
            ...currentUser,
            id: '00000000-0000-4000-8000-000000000098',
          })

          setCurrentUser(currentUser)

          return users.getState().accountRevision - accountRevision
        })

        expect(revisions).toBe(2)
        await expect(page.locator('[data-resume-row]')).toHaveCount(4)
      }

      const revision = await restore.evaluate((s) => s.revision())

      await restore.evaluate((s) => s.release())
      await expect(dialog).toHaveAttribute('data-state', 'open')

      if (mode === 'switch' || mode === 'cancel') {
        expect(await restore.evaluate((s) => s.revision())).toBe(revision)
      }

      await expect(dialog.getByRole('alert')).toHaveCount(0)
    }

    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(opener).toBeFocused()
    await expect(page).toHaveURL(/\/resume$/)

    const { ids, savedId, original, current } = await restore.evaluate((s) =>
      s.summary(),
    )

    const count = mode === 'cancel' ? 3 : 4

    expect(original).toBeTruthy()
    expect(current).toBe(original)
    expect(ids).toEqual(mode === 'cancel' ? [] : [savedId])
    await expect(page.locator('[data-resume-row]')).toHaveCount(count)

    await expect(page.getByRole('tab', { name: '全部' })).toHaveAttribute(
      'aria-description',
      count + ' 份',
    )

    if (mode !== 'cancel') {
      expect(savedId).toMatch(/^local-/)

      await expect(
        page.locator('[data-resume-row="' + savedId + '"]'),
      ).toContainText('本地还原')
    }

    expect(sent).toEqual([])
  })
}

test('搜索期间还原失败会说明怎样找到已保存的副本，不擅自清空搜索', async ({
  page,
  baseURL,
}) => {
  const { opener, dialog } = await openCreation(page, baseURL)

  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)

  const search = page.getByRole('searchbox')
  const rows = page.locator('[data-resume-row]')

  await search.fill('前端开发')
  await expect(rows).toHaveCount(2)
  await opener.click()
  await dialog.getByText('导入旧简历').click()

  const restore = await interruptRestore(page, 'missing')

  await dialog
    .locator('input[type=file]')
    .setInputFiles(await validBackup(page))

  await expect(dialog.getByRole('alert')).toContainText(
    /已保存.*清空搜索.*全部/,
  )

  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(search).toHaveValue('前端开发')
  await expect(rows).toHaveCount(2)
  await search.clear()
  await expect(rows).toHaveCount(4)
  await expect(rows.filter({ hasText: '本地还原' })).toHaveCount(1)

  const { ids, savedId, current, original } = await restore.evaluate((s) =>
    s.summary(),
  )

  expect(ids).toEqual([savedId])
  expect(current).toBe(original)
})

test('空库导入备份后读回失败，关窗后显示副本并回焦表头创建按钮', async ({
  page,
  baseURL,
}) => {
  await setupNetwork(page, baseURL)

  await page.route(
    'https://p0.invalid/rest/v1/rpc/get_app_github_stars',
    (route) => route.fulfill({ json: null }),
  )

  await page.goto('/resume')
  await page.getByRole('button', { name: '导入旧简历' }).click()

  const dialog = page.getByRole('dialog', { name: '创建简历' })
  const restore = await interruptRestore(page, 'missing')

  await dialog
    .locator('input[type=file]')
    .setInputFiles(await validBackup(page))

  await expect(dialog.getByRole('alert')).toBeVisible()
  await expect(dialog.getByRole('alert')).toContainText(/已保存.*简历库/)
  // 等待旧入口实际退出，确保回焦时已有替代按钮。
  await expect(page.locator('[data-create-entry="import"]')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)

  await expect(
    page.getByRole('button', { name: '创建简历', exact: true }),
  ).toBeFocused()

  await expect(page.locator('[data-resume-row]')).toHaveCount(1)
  await expect(page.locator('[data-resume-row]')).toContainText('本地还原')
  await expect(page).toHaveURL(/\/resume$/)

  const { ids, savedId, current } = await restore.evaluate((s) => s.summary())

  expect(ids).toEqual([savedId])
  expect(current).toBeNull()
})

test('文件入口支持键盘选择 PDF、左右对照及重复打开', async ({
  page,
  baseURL,
}) => {
  const { opener, dialog, button } = await openCreation(page, baseURL)

  for (let index = 0; index < 2; index++) {
    await button('关闭创建简历').click()
    await expect(opener).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(dialog.getByText('导入旧简历')).toBeVisible()
  }

  await page.keyboard.press('Escape')
  await expect(opener).toBeFocused()

  const trigger = await opener.elementHandle()

  await page.keyboard.press('Enter')
  await expect(button('关闭创建简历')).toBeVisible()

  // 暂停面板退出，稳定复现遮罩已卸载、面板尚在的重开时机。
  const overlay = page.locator('[data-slot="dialog-overlay"]')

  await page.addStyleTag({
    content:
      '[data-slot="dialog-content"][data-state="closed"] { animation-play-state: paused !important; }',
  })

  await page.keyboard.press('Escape')
  await expect(overlay).toHaveCount(0)
  await expect(dialog).toHaveAttribute('data-state', 'closed')
  await trigger!.evaluate((el) => (el as HTMLButtonElement).click())
  await expect(dialog).toHaveAttribute('data-state', 'open')
  await expect(overlay).toHaveAttribute('data-state', 'open')
  await dialog.getByText('导入旧简历').click()

  const upload = button('选择文件')

  await expect(upload).toBeVisible()

  await expect(dialog.locator('[data-creation-layout]')).toHaveCSS(
    'opacity',
    '1',
  )

  await button('粘贴文字').press('Tab')
  await expect(upload).toBeFocused()

  const chooser = page.waitForEvent('filechooser')

  await upload.press('Enter')

  const doc = await PDFDocument.create()
  const firstPage = doc.addPage()

  firstPage.drawText('Lin Xiaoyun', { x: 60, y: 700 })
  firstPage.drawText('lin@example.com', { x: 60, y: 660 })

  await (
    await chooser
  ).setFiles({
    name: '工作简历.PDF',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await doc.save()),
  })

  const original = dialog.getByLabel('简历原文')
  const preview = dialog.getByRole('article', { name: '已填充的简历内容' })

  await expect(original).toContainText('lin@example.com')
  await expect(preview).toContainText('lin@example.com')
  await button('对照原文').click()
  await expect(original).toHaveCount(0)
  await expect(preview).toBeVisible()
})
