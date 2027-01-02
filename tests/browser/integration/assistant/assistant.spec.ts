import { expect, test } from '../../../support/playwright/test'
import {
  confirmChange,
  openAssistant,
  signOutFromAssistant,
  waitForAssistant,
} from '../../fixtures/assistant/actions'
import { signIn, ownerId } from '../../../support/playwright/auth'

test.beforeEach(async ({ page, baseURL }) => {
  await signIn(page)
  await openAssistant(page, baseURL)
})

test('本地写入失败时确认卡和工具均报错，重试成功后才记录 AI 来源', async ({
  page,
}) => {
  const id = await page.evaluate(() => window.assistant.createLocal('原文'))

  await page.evaluate(() => window.assistant.abortNextWrite())

  const result = await confirmChange(page, id, '新内容')

  expect(result).toEqual({ error: expect.any(String) })
  await expect(page.getByRole('alert')).toBeVisible()

  expect(await page.evaluate((id) => window.assistant.read(id), id)).toBe(
    '原文',
  )

  expect(
    await page.evaluate((id) => window.assistant.evidence(id), id),
  ).toEqual([])

  expect(
    await page.evaluate(() => {
      const { pendingChanges, syncError } = window.assistant.editor()

      return { pendingChanges, syncError }
    }),
  ).toEqual({ pendingChanges: true, syncError: expect.any(String) })

  expect(await confirmChange(page, id, '新内容')).toMatchObject({
    ok: true,
    resumeId: id,
  })

  await expect(
    page.getByRole('status').filter({ hasText: '已应用：' }),
  ).toBeVisible()

  await page.reload()
  await waitForAssistant(page)

  expect(await page.evaluate((id) => window.assistant.read(id), id)).toBe(
    '新内容',
  )

  expect(
    await page.evaluate((id) => window.assistant.evidence(id), id),
  ).toEqual([
    expect.objectContaining({
      kind: 'ai',
      section: 'self_evaluation',
      text: '新内容',
    }),
  ])
})

test('初始化失败后再次修改会重新读取目标，简历仍不存在时不能写入', async ({
  page,
}) => {
  const missing = 'local-00000000-0000-4000-8000-000000000000'

  await expect(
    page.evaluate(
      (id) => window.assistant.editor().loadResumeData(id),
      missing,
    ),
  ).rejects.toThrow('离线简历不存在')

  await expect(
    page.evaluate(
      (id) =>
        window.assistant.apply(id, 'self_evaluation', {
          expected: { content: '' },
          next: { content: '无目标' },
        }),
      missing,
    ),
  ).rejects.toThrow('离线简历不存在')

  expect(
    await page.evaluate(() => {
      const { currentResumeId, isInitialized, self_evaluation } =
        window.assistant.editor()

      return {
        currentResumeId,
        isInitialized,
        content: self_evaluation.content,
      }
    }),
  ).toEqual({ currentResumeId: null, isInitialized: false, content: '' })
})

test('等待确认时退出账户不接受原提案', async ({ page }) => {
  const id = await page.evaluate(() => window.assistant.createLocal('原文'))

  await page.evaluate((id) => window.assistant.propose(id, '新内容'), id)

  const accept = page.getByRole('button', { name: '确认应用' })

  await expect(accept).toBeVisible()
  await signOutFromAssistant(page)
  await expect(accept).toBeHidden()

  await page.goto('/tests/browser/fixtures/assistant/assistant.html')
  await waitForAssistant(page)
  await expect(accept).toHaveCount(0)

  expect(await page.evaluate((id) => window.assistant.read(id), id)).toBe(
    '原文',
  )
})

test('连续编辑和切换时保存各自的最新快照，回到第一份仍能读回', async ({
  page,
}) => {
  const snapshots = await page.evaluate(async () => {
    const { editor, createLocal, read } = window.assistant
    const a = await createLocal('A')
    const b = await createLocal('B')

    await editor().loadResumeData(a)
    editor().updateForm('self_evaluation', { content: 'A1' })

    const saving = editor().manualSync()

    editor().updateForm('self_evaluation', { content: 'A2' })
    editor().updateForm('self_evaluation', { content: 'A3' })
    await Promise.all([saving, editor().loadResumeData(b)])

    const loaded = editor().self_evaluation.content

    editor().updateForm('self_evaluation', { content: 'B1' })
    await editor().loadResumeData(a)

    return {
      loaded,
      reopened: editor().self_evaluation.content,
      a: await read(a),
      b: await read(b),
      pending: editor().pendingChanges,
    }
  })

  expect(snapshots).toEqual({
    loaded: 'B',
    reopened: 'A3',
    a: 'A3',
    b: 'B1',
    pending: false,
  })
})

test('保存中离开编辑器，旧会话不返回成功，也不会改写另一份简历', async ({
  page,
}) => {
  const change = await page.evaluate(async () => {
    const { editor, createLocal, apply, read } = window.assistant
    const a = await createLocal('A')
    const b = await createLocal('B')

    await editor().loadResumeData(a)

    const saving = apply(a, 'self_evaluation', {
      expected: { ...editor().self_evaluation },
      next: { ...editor().self_evaluation, content: 'A1' },
    }).then(
      () => 'ok',
      () => 'error',
    )

    editor().cleanup()
    await editor().loadResumeData(b)

    return {
      result: await saving,
      loaded: editor().self_evaluation.content,
      saved: await read(b),
    }
  })

  expect(change).toEqual({ result: 'error', loaded: 'B', saved: 'B' })
})

test('画布撤销和重做失败时保留既有标记，保存成功才更新消息', async ({
  page,
}) => {
  const updates: boolean[] = []

  await page.route('https://p0.invalid/rest/v1/ai_messages?*', (route) => {
    const request = route.request()
    const params = new URL(request.url()).searchParams
    const id = params.get('id')!.slice(3)
    const { parts, revision } = request.postDataJSON()
    const [next] = parts

    expect(request.method()).toBe('PATCH')
    expect(params.get('conversation_id')).toBe('eq.test')
    expect(params.get('user_id')).toBe('eq.' + ownerId)
    expect(params.get('revision')).toBe('eq.' + updates.length)
    expect(revision).toBe(updates.length + 1)
    expect(next.toolCallId).toBe('update')
    updates.push(next.undone)

    return route.fulfill({
      json: [
        {
          id,
          parts,
          user_id: ownerId,
          created_at: new Date().toISOString(),
          revision,
          role: 'assistant',
          conversation_id: 'test',
        },
      ],
    })
  })

  const id = await page.evaluate(() => window.assistant.createLocal('原文'))

  expect(await confirmChange(page, id, '新内容')).toMatchObject({ ok: true })
  await page.evaluate(() => window.assistant.showChangeLog())

  const undo = page.getByRole('button', { name: '撤销', exact: true })
  const redo = page.getByRole('button', { name: '重做', exact: true })
  const read = () => page.evaluate((id) => window.assistant.read(id), id)

  await page.evaluate(() => window.assistant.abortNextWrite())
  await undo.click()
  await expect(page.getByText('撤销未完成')).toBeVisible()
  await expect(undo).toBeEnabled()
  expect(updates).toEqual([])
  expect(await read()).toBe('新内容')

  await undo.click()
  await expect(redo).toBeEnabled()
  expect(updates).toEqual([true])
  expect(await read()).toBe('原文')

  await page.evaluate(() => window.assistant.abortNextWrite())
  await redo.click()
  await expect(page.getByText('重新应用未完成')).toBeVisible()
  await expect(redo).toBeEnabled()
  expect(updates).toEqual([true])
  expect(await read()).toBe('原文')

  await redo.click()
  await expect(undo).toBeEnabled()
  expect(updates).toEqual([true, false])
  expect(await read()).toBe('新内容')
})

test('画布撤销正文成功但消息保存失败，保留撤销结果并提示核对记录', async ({
  page,
}) => {
  await page.route('https://p0.invalid/rest/v1/ai_messages?*', (route) =>
    route.fulfill({ status: 400, json: { message: '消息写入失败' } }),
  )

  const id = await page.evaluate(() => window.assistant.createLocal('原文'))

  expect(await confirmChange(page, id, '新内容')).toMatchObject({ ok: true })
  await page.evaluate(() => window.assistant.showChangeLog())
  await page.getByRole('button', { name: '撤销', exact: true }).click()

  await expect(page.getByText('简历已更新，记录待核对。')).toBeVisible()

  await expect(
    page.getByRole('button', { name: '撤销', exact: true }),
  ).toBeEnabled()

  await expect(page.getByText('已撤销该修改')).toHaveCount(0)

  expect(await page.evaluate((id) => window.assistant.read(id), id)).toBe(
    '原文',
  )
})
