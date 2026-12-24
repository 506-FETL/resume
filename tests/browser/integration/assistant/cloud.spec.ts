import { expect, test } from '../../../support/playwright/test'
import { next as Automerge } from '@automerge/automerge'
import { createLegacyResumeEntryId } from '../../../../supabase/functions/shared/resume-comment-core/anchors/identity.ts'
import { decode, resumeId, serveCloudResume } from '../../fixtures/cloud'
import {
  confirmChange,
  openAssistant,
  waitForAssistant,
} from '../../fixtures/assistant/actions'
import { ownerId, signIn } from '../../../support/playwright/auth'

test.beforeEach(async ({ page, baseURL }) => {
  await signIn(page)
  await openAssistant(page, baseURL)
})

test('云端冲突、回执缺项和目标不符均不算保存，重试沿用上次确认的版本', async ({
  page,
}) => {
  const cloud = await serveCloudResume(page)

  for (const response of ['error', 'incomplete', 'wrong-id'] as const) {
    cloud.response = response

    expect(await confirmChange(page, resumeId, '新内容')).toEqual({
      error: expect.any(String),
    })

    await expect(page.getByRole('alert')).toBeVisible()

    expect(
      await page.evaluate((id) => window.assistant.evidence(id), resumeId),
    ).toEqual([])

    expect(
      await page.evaluate(() => window.assistant.editor().pendingChanges),
    ).toBe(true)
  }

  cloud.response = 'success'

  expect(await confirmChange(page, resumeId, '新内容')).toMatchObject({
    ok: true,
    resumeId,
  })

  expect(cloud.calls).toHaveLength(5)

  const [init, ...saves] = cloud.calls

  expect(init.p_expected_heads).toBeNull()
  expect(init.p_config).toEqual({})
  expect(decode(init).self_evaluation.content).toBe('原文')

  for (const save of saves) {
    const doc = decode(save)

    expect(save.p_user_id).toBe(ownerId)
    expect(save.p_resume_id).toBe(resumeId)
    expect(save.p_expected_heads).toEqual(init.p_document.heads)
    expect(save.p_document.heads).toEqual(Automerge.getHeads(doc))
    expect(save.p_config.self_evaluation).toEqual({ content: '新内容' })
    expect(doc.self_evaluation).toEqual(save.p_config.self_evaluation)
  }

  await page.reload()
  await waitForAssistant(page)

  const reloaded = await page.evaluate(async (id) => {
    await window.assistant.editor().loadResumeData(id)

    return window.assistant.editor().self_evaluation.content
  }, resumeId)

  expect(reloaded).toBe('新内容')

  expect(
    await page.evaluate((id) => window.assistant.evidence(id), resumeId),
  ).toEqual([expect.objectContaining({ kind: 'ai', text: '新内容' })])
})

test('连续保存时各次请求中的表单和文档对应同一快照，并使用上一笔回执版本', async ({
  page,
}) => {
  const cloud = await serveCloudResume(page)

  await page.evaluate(async (id) => {
    const { editor } = window.assistant

    await editor().loadResumeData(id)
    editor().updateForm('self_evaluation', { content: '初稿' })

    const saving = editor().manualSync()

    editor().updateForm('self_evaluation', { content: '修改稿' })
    editor().updateForm('self_evaluation', { content: '定稿' })
    await saving
  }, resumeId)

  expect(cloud.calls).toHaveLength(3)

  const [init, first, last] = cloud.calls

  expect(first.p_expected_heads).toEqual(init.p_document.heads)
  expect(last.p_expected_heads).toEqual(first.p_document.heads)

  expect(
    [first, last].map((save) => decode(save).self_evaluation.content),
  ).toEqual(['初稿', '定稿'])

  expect(
    [first, last].map((save) => save.p_config.self_evaluation?.content),
  ).toEqual(['初稿', '定稿'])
})

test('ATS 修复旧经历只提交目标栏目，保留修改前的条目身份和表单基线', async ({
  page,
}) => {
  const cloud = await serveCloudResume(page)
  const before = cloud.summary.updated_at

  const legacy = {
    companyName: '原公司',
    position: '工程师',
    workDuration: ['2021-01', '2022-01'],
    workInfo: '负责网页开发',
  }

  const entryId = createLegacyResumeEntryId({
    sectionKey: 'work_experience',
    collectionKey: 'items',
    index: 0,
    value: legacy,
  })

  Object.assign(cloud.config, { work_experience: { items: [legacy] } })

  await page.evaluate(
    async ({ id, entryId }) => {
      const { syncAutomergeDocument } = await window.assistant.sync()

      const suggestions = [
        {
          kind: 'replace_text',
          valueType: 'string',
          locate: {
            path: 'work_experience.items[0].companyName',
            entryId,
            sectionLabel: '工作经历',
            fieldLabel: '公司名称',
            itemLabel: null,
          },
          before: '原公司',
          after: '新公司',
          reason: '测试',
          fixed: false,
        },
      ]

      await syncAutomergeDocument(id, suggestions)
    },
    { id: resumeId, entryId },
  )

  expect(cloud.calls).toHaveLength(2)

  const [init, fix] = cloud.calls

  expect(fix.p_expected_updated_at).toBe(before)
  expect(fix.p_expected_heads).toEqual(init.p_document.heads)

  const expected = { items: [{ ...legacy, companyName: '新公司', entryId }] }

  expect(fix.p_config).toEqual({ work_experience: expected })
  expect(decode(fix).work_experience).toEqual(expected)
})

test('确认后复查原文期间账户 A→B→A，不再写入已打开的简历', async ({ page }) => {
  const cloud = await serveCloudResume(page)

  await page.evaluate(async (id) => {
    await window.assistant.editor().loadResumeData(id)
    window.assistant.propose(id, '不应写入')
  }, resumeId)

  const accept = page.getByRole('button', { name: '确认应用' })

  await expect(accept).toBeVisible()

  await page.route(
    'https://p0.invalid/rest/v1/resume_config?*',
    async (route) => {
      await page.evaluate(() => window.assistant.switchBack())
      await route.fallback()
    },
    { times: 1 },
  )

  await accept.click()

  expect(await page.evaluate(() => window.assistant.result())).toMatchObject({
    error: expect.any(String),
  })

  expect(cloud.calls).toHaveLength(1)
  expect(cloud.config.self_evaluation.content).toBe('原文')
})

test('服务器已提交但回执丢失时，重新确认相同内容可成功并继续编辑', async ({
  page,
}) => {
  const cloud = await serveCloudResume(page)

  cloud.response = 'lost'

  expect(await confirmChange(page, resumeId, '第一版')).toEqual({
    error: expect.any(String),
  })

  expect(cloud.config.self_evaluation.content).toBe('第一版')

  expect(
    await page.evaluate((id) => window.assistant.evidence(id), resumeId),
  ).toEqual([])

  const committedHeads = cloud.document!.heads
  const committedAt = cloud.summary.updated_at

  cloud.response = 'success'

  expect(await confirmChange(page, resumeId, '第一版')).toMatchObject({
    ok: true,
    resumeId,
    before: { content: '原文' },
    after: { content: '第一版' },
  })

  expect(
    await page.evaluate((id) => window.assistant.evidence(id), resumeId),
  ).toEqual([
    expect.objectContaining({
      kind: 'ai',
      section: 'self_evaluation',
      text: '第一版',
    }),
  ])

  expect(cloud.document!.heads).toEqual(committedHeads)
  expect(cloud.summary.updated_at).toBe(committedAt)

  expect(
    await page.evaluate(() => window.assistant.editor().pendingChanges),
  ).toBe(false)

  expect(await confirmChange(page, resumeId, '第二版')).toMatchObject({
    ok: true,
    resumeId,
  })

  expect(cloud.config.self_evaluation.content).toBe('第二版')
  expect(decode(cloud.calls.at(-1)!).self_evaluation.content).toBe('第二版')
})

test('评论同步失败时，正文已保存的事实与评论错误可以独立读取', async ({
  page,
}) => {
  const cloud = await serveCloudResume(page)

  await page.evaluate(async (id) => {
    const { registerWorkingDocumentSync } = await window.assistant.comments()

    registerWorkingDocumentSync(id, async () => {
      throw new Error('评论同步测试失败')
    })
  }, resumeId)

  expect(await confirmChange(page, resumeId, '新内容')).toMatchObject({
    ok: true,
    resumeId,
  })

  expect(cloud.config.self_evaluation.content).toBe('新内容')

  expect(
    await page.evaluate(() => window.assistant.editor().syncError),
  ).toBeNull()

  await expect(
    page.evaluate(async (id) => {
      const { assertWorkingDocumentCommentsReady } =
        await window.assistant.comments()

      await assertWorkingDocumentCommentsReady(id)
    }, resumeId),
  ).rejects.toThrow('评论同步测试失败')
})
