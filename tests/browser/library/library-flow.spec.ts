import { expect, test, type Page } from '../../support/playwright/test'
import { Document, Packer, Paragraph } from 'docx'
import { setupNetwork } from '../../support/playwright/network'
import { signIn } from '../../support/playwright/auth'

const api = 'https://p0.invalid'
const counts = { all: 0, roots: 0, variants: 0, readyVariants: 0, pending: 0 }

const sample = [
  '林晓云',
  'lin@example.com',
  '工作经历',
  '青山科技 | 前端开发 | 2024.05 至今',
  '维护组件库',
]

test.beforeEach(async ({ page, baseURL }) => {
  await setupNetwork(page, baseURL)
})

async function createWithTemplate(page: Page, name?: string) {
  const dialog = page.getByRole('dialog', { name: '创建简历' })

  await dialog.getByRole('button', { name: '选择验收模板' }).click()
  await dialog.getByRole('button', { name: '下一步' }).click()

  const input = dialog.getByRole('textbox', { name: '简历名称' })

  await expect(input).toBeEditable()

  if (name) await input.fill(name)

  await dialog.getByRole('button', { name: '创建简历', exact: true }).click()
  await expect(page).toHaveURL(/\/resume\/editor/)
}

async function removeOnlyItem(page: Page) {
  await page.getByRole('button', { name: '简历更多操作' }).click()
  await page.getByRole('menuitem', { name: '删除简历' }).click()

  await page
    .getByRole('dialog')
    .getByRole('button', { name: '删除', exact: true })
    .click()
}

test('窄屏下工作台直接创建空白稿，单页保留搜索和筛选，最后一份删除后回到空库', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/workspace')

  const example = page.getByRole('button', { name: '从示例开始' })
  const dialog = page.getByRole('dialog')

  for (let i = 0; i < 2; i++) {
    await example.click()

    await expect(
      dialog.getByRole('heading', { name: '选择示例' }),
    ).toBeVisible()

    await page.keyboard.press('Escape')
    await expect(example).toBeFocused()
  }

  await page.getByRole('button', { name: '新建空白简历' }).click()
  await createWithTemplate(page, '空白稿验收')

  await expect(page.getByRole('textbox', { name: /姓名/ })).toHaveValue('', {
    timeout: 15000,
  })

  await expect(page.getByRole('textbox', { name: /邮箱/ })).toHaveValue('')

  const sections = page.getByRole('combobox', { name: '切换栏目' })

  await sections.click()
  await page.getByRole('option', { name: '项目经验' }).click()
  await expect(sections).toContainText('项目经验')
  await page.goto('/workspace')
  await expect(page.getByText('空白稿验收', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '继续编辑' })).toBeVisible()
  await page.getByRole('button', { name: '查看全部简历' }).click()

  const search = page.getByRole('searchbox')
  const pagination = page.getByRole('navigation', { name: '简历分页' })

  await expect(page.locator('[data-resume-row]')).toHaveCount(1)
  await expect(pagination).toHaveCount(0)
  await search.fill('找不到的简历')
  await expect(page.getByText('未找到匹配的简历')).toBeVisible()

  await page
    .getByRole('tabpanel')
    .getByRole('button', { name: '清空搜索' })
    .click()

  await expect(search).toHaveValue('')
  await page.getByRole('tab', { name: '岗位版本' }).click()
  await expect(page.getByText('还没有可用的岗位版本')).toBeVisible()
  await search.fill('无匹配项')

  const results = page.getByRole('tabpanel')

  await expect(results.getByText('未找到匹配的简历')).toBeVisible()

  await expect(
    results.getByRole('button', { name: '查看全部简历' }),
  ).toHaveCount(0)

  await results.getByRole('button', { name: '清空搜索' }).click()
  await expect(search).toBeFocused()
  await expect(results.getByText('还没有可用的岗位版本')).toBeVisible()
  await page.getByRole('button', { name: '查看全部简历' }).click()

  await expect(
    page.getByRole('tab', { name: '全部', exact: true }),
  ).toBeFocused()

  await expect(page.locator('[data-resume-row]')).toHaveCount(1)
  await removeOnlyItem(page)

  await expect(
    page.getByRole('region', { name: '创建第一份简历' }),
  ).toBeFocused()

  await expect(search).toHaveCount(0)
  await expect(pagination).toHaveCount(0)

  await expect(
    page.getByRole('button', { name: '创建简历', exact: true }),
  ).toHaveCount(1)

  await page.getByRole('button', { name: '撤销删除' }).click()
  await expect(page.locator('[data-resume-row]')).toHaveCount(1)
  await page.reload()

  await expect(
    page.getByText('空白稿验收', { exact: true }).first(),
  ).toBeVisible()
})

test('导入 DOCX 后真实创建，用十份较新的本地稿验证页外搜索和末页删除', async ({
  page,
}) => {
  await page.goto('/resume')
  await page.getByRole('button', { name: '导入旧简历' }).click()

  const dialog = page.getByRole('dialog')
  const chooser = page.waitForEvent('filechooser')

  await dialog.getByRole('button', { name: '选择文件' }).click()

  const doc = new Document({
    sections: [{ children: sample.map((line) => new Paragraph(line)) }],
  })

  await (
    await chooser
  ).setFiles({
    name: '投递原稿.docx',
    mimeType:
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    buffer: await Packer.toBuffer(doc),
  })

  await expect(dialog.getByText('林晓云', { exact: true })).toBeVisible()
  await dialog.getByRole('button', { name: '选择模板' }).click()
  await createWithTemplate(page)

  await expect(
    page
      .getByRole('region', { name: '页面内容' })
      .getByText('林晓云', { exact: true }),
  ).toBeVisible({ timeout: 15000 })

  await page.evaluate(async () => {
    const path = '/src/modules/resume/adapters/indexeddb/storage/database.ts'

    const { getDB } = (await import(
      path
    )) as typeof import('@/modules/resume/adapters/indexeddb/storage/database')

    const db = await getDB()
    const [original] = await db.getAll('resumes')
    const tx = db.transaction('resumes', 'readwrite')

    for (let i = 0; i < 10; i++) {
      await tx.store.add({
        ...original,
        resume_id: 'local-' + crypto.randomUUID(),
        display_name: '较新简历' + i,
        updated_at: new Date(
          Date.parse(original.updated_at) + 10000 + i,
        ).toISOString(),
      })
    }

    await tx.done
  })

  await page.goto('/resume')

  const rows = page.locator('[data-resume-row]')
  const pagination = page.getByRole('navigation', { name: '简历分页' })

  await expect(rows).toHaveCount(10)
  await expect(pagination).toContainText('第 1 / 2 页')
  await expect(page.getByText('投递原稿', { exact: true })).toHaveCount(0)

  const search = page.getByRole('searchbox')

  await search.fill('投递原稿')
  await expect(rows).toHaveCount(1)
  await expect(pagination).toHaveCount(0)
  await search.clear()
  await expect(rows).toHaveCount(10)
  await page.getByRole('button', { name: '下一页简历' }).click()
  await expect(pagination).toContainText('第 2 / 2 页')
  await expect(rows).toHaveCount(1)
  await expect(rows).toContainText('投递原稿')
  await removeOnlyItem(page)
  await expect(rows).toHaveCount(10)
  await expect(pagination).toHaveCount(0)
  await expect(page.getByRole('tabpanel')).toBeFocused()
})

async function openSignedInImport(page: Page) {
  await signIn(page)

  await page.route(api + '/rest/v1/resume_config?*', (r) =>
    r.fulfill({ json: [] }),
  )

  await page.route(api + '/rest/v1/rpc/get_resume_library_counts', (r) =>
    r.fulfill({ json: counts }),
  )

  await page.goto('/resume')

  await expect(
    page.getByRole('heading', { name: '开始写第一份简历' }),
  ).toBeVisible({
    timeout: 15000,
  })

  await expect(page.getByRole('link', { name: '登录并同步' })).toHaveCount(0)
  await page.getByRole('button', { name: '创建简历', exact: true }).click()

  const dialog = page.getByRole('dialog')

  await expect(dialog.getByText('新建空白简历')).toBeVisible()
  await expect(dialog.getByText('按岗位改写')).toHaveCount(0)
  await dialog.getByRole('button', { name: '导入旧简历', exact: true }).click()

  const checkbox = dialog.getByRole('checkbox', { name: '使用在线辅助识别' })

  await expect(checkbox).not.toBeChecked()
  await expect(checkbox).toHaveAccessibleDescription('不占用 AI 额度')
  await expect(dialog.getByText('不占用 AI 额度')).toHaveClass(/sr-only/)
  await dialog.getByRole('button', { name: '粘贴文字' }).click()

  return { dialog, checkbox }
}

test('登录后粘贴简历默认仅本机识别，开启辅助后仅发送文字，失败保留本机结果', async ({
  page,
}) => {
  const sent: unknown[] = []

  await page.route(api + '/functions/v1/resume-import', (r) => {
    sent.push(r.request().postDataJSON())

    return r.fulfill({ status: 429, json: { error: 'rate_limited' } })
  })

  const { dialog, checkbox } = await openSignedInImport(page)

  await dialog
    .getByRole('textbox', { name: '简历内容' })
    .fill(sample.join('\n'))

  await dialog.getByRole('button', { name: '导入', exact: true }).click()
  await expect(dialog.getByText('林晓云', { exact: true })).toBeVisible()
  expect(sent).toEqual([])
  await dialog.getByRole('button', { name: '返回' }).click()
  await checkbox.check()
  await expect(dialog.getByText(/发送给在线模型/)).toBeVisible()
  await dialog.getByRole('button', { name: '导入', exact: true }).click()
  await expect(dialog.getByText(/已保留本机填充结果/)).toBeVisible()
  await expect(dialog.getByText('林晓云', { exact: true })).toBeVisible()
  expect(sent).toEqual([{ text: sample.join('\n') }])
})

test('在线识别补出工作经历，预览中日期和职责分开显示', async ({ page }) => {
  const { dialog, checkbox } = await openSignedInImport(page)
  const heading = '海风公司 | 2020.1 至 2022.3'
  const body = '到杭州负责招聘'
  const text = ['林晓云', 'lin@example.com', heading, body].join('\n')

  function span(value: string) {
    const start = heading.indexOf(value)

    return { line: 2, start, end: start + value.length }
  }

  const fields = {
    title: span('海风公司'),
    startDate: span('2020.1'),
    endDate: span('2022.3'),
  }

  const mapping = {
    basics: {},
    sections: [],
    entries: [{ section: 'work_experience', start: 2, end: 3, fields }],
  }

  await page.route(api + '/functions/v1/resume-import', (route) =>
    route.fulfill({ json: { version: 1, mapping } }),
  )

  await dialog.getByRole('textbox', { name: '简历内容' }).fill(text)
  await checkbox.check()
  await expect(dialog.getByText(/发送给在线模型/)).toBeVisible()
  await dialog.getByRole('button', { name: '导入', exact: true }).click()

  const preview = dialog.getByRole('article', { name: '已填充的简历内容' })

  await expect(preview.getByText('海风公司', { exact: true })).toBeVisible()

  await expect(
    preview.getByText('2020-01 — 2022-03', { exact: true }),
  ).toBeVisible()

  await expect(preview.getByText(body, { exact: true })).toBeVisible()
})

function cloudSummaries(length: number) {
  return Array.from({ length }, (_, index) => ({
    resume_id: '00000000-0000-4000-8000-' + String(index + 1).padStart(12, '0'),
    display_name: '原始稿' + index,
    type: 'default',
    created_at: '2026-12-01T12:00:00Z',
    updated_at: '2026-12-01T12:00:00Z',
    template_binding: null,
  }))
}

for (const lastRemoved of [false, true]) {
  test(
    lastRemoved
      ? '第二页失败期间末项消失，重试后核对总数并隐藏失效的下一页'
      : '翻到第二页失败后保留首页，重试仍请求第二页并将焦点交给列表',
    async ({ page }) => {
      await signIn(page)
      await page.setViewportSize({ width: 390, height: 844 })

      const rows = cloudSummaries(11)
      const offsets: number[] = []

      let reads = 0

      await page.route(api + '/rest/v1/rpc/get_resume_library_counts', (r) => {
        reads++

        return r.fulfill({
          json: { ...counts, all: rows.length, roots: rows.length },
        })
      })

      await page.route(api + '/rest/v1/resume_config?*', (r) => {
        const query = new URL(r.request().url()).searchParams
        const offset = Number(query.get('offset'))

        if (!query.has('resume_id')) offsets.push(offset)
        if (offset === 10 && offsets.length === 2)
          return r.fulfill({ status: 400, json: { message: '读取失败' } })

        return r.fulfill({ json: rows.slice(offset, offset + 10) })
      })

      await page.goto('/resume')

      const pagination = page.getByRole('navigation', { name: '简历分页' })
      const cards = page.locator('[data-resume-row]')

      await expect(pagination).toContainText('第 1 / 2 页')
      await expect(cards).toHaveCount(10)
      await page.getByRole('button', { name: '下一页简历' }).click()

      const error = page
        .getByRole('status')
        .filter({ hasText: '刷新失败，保留上次数据' })

      await expect(error).toBeVisible()
      await expect(pagination).toContainText('第 1 / 2 页')
      await expect(cards).toHaveCount(10)

      if (lastRemoved) rows.pop()

      await error.getByRole('button', { name: '重试' }).click()

      if (lastRemoved) {
        await expect(pagination).toHaveCount(0)
        await expect(cards).toHaveCount(10)
        await expect(error).toHaveCount(0)

        // 分页会先消失，等 React Query 依次刷新已读的两页再核对请求。
        await expect
          .poll(() => ({ reads, offsets }))
          .toEqual({
            reads: 2,
            offsets: [0, 10, 10, 0, 10],
          })

        return
      }

      await expect(pagination).toContainText('第 2 / 2 页')
      await expect(cards).toHaveCount(1)
      await expect(cards).toContainText('原始稿10')
      await expect(page.getByRole('tabpanel')).toBeFocused()
      expect(offsets).toEqual([0, 10, 10])
    },
  )
}

test('简历数量、搜索结果和匹配数量读取失败时分别重试，不清空搜索条件', async ({
  page,
}) => {
  await signIn(page)

  const rpc = api + '/rest/v1/rpc/'
  const failure = { status: 400, json: { message: '读取失败' } }

  // 所有简历均已缓存时，搜索会在本地直接完成。
  const firstPage = cloudSummaries(10)

  await page.route(api + '/rest/v1/resume_config?*', (r) =>
    r.fulfill({ json: firstPage }),
  )

  await page.route(rpc + 'get_resume_library_counts', (r) => r.fulfill(failure))

  await page.route(rpc + 'search_resume_library_page?*', (r) =>
    r.fulfill(failure),
  )

  await page.route(rpc + 'search_resume_library_counts', (r) =>
    r.fulfill(failure),
  )

  await page.goto('/resume')

  const search = page.getByRole('searchbox')
  const pagination = page.getByRole('navigation', { name: '简历分页' })

  await expect(page.locator('[data-resume-row]')).toHaveCount(10, {
    timeout: 15000,
  })

  await expect(pagination).toContainText('总页数暂不可用')

  await page.route(rpc + 'get_resume_library_counts', (r) =>
    r.fulfill({ json: { ...counts, all: 11, roots: 11 } }),
  )

  await page.getByRole('button', { name: '重试统计' }).click()
  await expect(pagination).toContainText('第 1 / 2 页')
  await search.fill('未匹配到的名称')

  const retry = page
    .getByRole('status')
    .filter({ hasText: '简历加载失败' })
    .getByRole('button', { name: '重试', exact: true })

  await expect(retry).toBeVisible()
  await expect(page.locator('[data-resume-row]')).toHaveCount(0)
  await expect(page.getByRole('button', { name: '多选' })).toBeDisabled()
  await expect(page.getByText('未找到匹配的简历')).toHaveCount(0)

  await page.route(rpc + 'search_resume_library_page?*', (r) =>
    r.fulfill({ json: [] }),
  )

  await retry.click()
  await expect(page.getByText('未找到匹配的简历')).toBeVisible()
  await expect(pagination).toContainText('重试匹配数量')

  await page.route(rpc + 'search_resume_library_counts', (r) =>
    r.fulfill({ json: counts }),
  )

  const retryCount = page.getByRole('button', { name: '重试匹配数量' })

  await retryCount.focus()
  await retryCount.press('Enter')
  await expect(pagination).toHaveCount(0)
  await expect(page.getByRole('tabpanel')).toBeFocused()
  await expect(search).toHaveValue('未匹配到的名称')
  await expect(page.getByText('未找到匹配的简历')).toBeVisible()
})

test('编辑期间更新让卡片退出搜索结果，保留草稿并在关闭后回焦列表', async ({
  page,
}) => {
  await page.goto('/resume')
  await page.getByRole('button', { name: '创建简历', exact: true }).click()

  const dialog = page.getByRole('dialog')

  await dialog.getByRole('button', { name: /新建空白简历/ }).click()
  await createWithTemplate(page, '原稿标题')
  await page.goto('/resume')

  const search = page.getByRole('searchbox')
  const card = page.locator('[data-resume-row]')

  await search.fill('未命中')
  await expect(card).toHaveCount(0)
  await search.fill('原稿标题')
  await expect(card).toHaveCount(1)

  const id = await card.getAttribute('data-resume-row')

  await card.getByRole('button', { name: '简历更多操作' }).click()
  await page.getByRole('menuitem', { name: '编辑信息' }).click()

  const field = dialog.getByRole('textbox', { name: /简历名称/ })

  await field.fill('窗口里的新草稿')

  // 与实时 UPDATE 使用同一失效入口，不依赖保存回执是否先到。
  await page.evaluate(async (id) => {
    const dbPath = '/src/modules/resume/adapters/indexeddb/storage/database.ts'
    const storePath = '/src/modules/resume/library/store/index.ts'

    const { getDB } = (await import(
      dbPath
    )) as typeof import('@/modules/resume/adapters/indexeddb/storage/database')

    const { default: library } = (await import(
      storePath
    )) as typeof import('@/modules/resume/library/store')

    const db = await getDB()
    const original = await db.get('resumes', id!)
    const updated_at = new Date().toISOString()

    await db.put('resumes', {
      ...original!,
      display_name: '另一处已改名',
      updated_at,
    })

    await library.getState().invalidateLibrary()
  }, id)

  await expect(card).toHaveCount(0)
  await expect(field).toHaveValue('窗口里的新草稿')
  await dialog.getByRole('button', { name: '保存', exact: true }).click()
  await expect(page.getByText(/简历信息已变化/)).toBeVisible()
  await expect(field).toHaveValue('窗口里的新草稿')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('tabpanel')).toBeFocused()
  await search.fill('')
  await expect(card).toContainText('另一处已改名')
})
