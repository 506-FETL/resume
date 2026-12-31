import { next as Automerge } from '@automerge/automerge'
import { expect, it } from 'vitest'
import { db, result } from '@/lib/transport/supabase/__SPEC__/query-client'
import { buildResumeSnapshot } from '../../../../domain/history/build-snapshot'
import { decodeBase64ToBytes } from '../../shared/utils'
import { prepareRestoreDocument } from '../sync'
import type { AutomergeResumeDocument } from '../schema'

const original = buildResumeSnapshot({
  templateBinding: {
    source: 'official',
    templateId: 'classic',
    templateVersion: 1,
  },
  basics: { name: '当前简历' },
})

const saved = buildResumeSnapshot({ ...original, basics: { name: '历史版本' } })

it('恢复预演只生成内存候选，保留原文档的变更头和版本，未提交时不触碰持久化内容', async () => {
  result(null)

  const initial = await prepareRestoreDocument('resume', 'user', original)

  expect(initial.expectedHeads).toBeNull()

  const previous = initial.document

  result(previous)

  const candidate = await prepareRestoreDocument('resume', 'user', saved)

  expect(candidate.expectedHeads).toEqual(previous.heads)
  expect(candidate.document.heads).not.toEqual(previous.heads)

  expect(candidate.document.document_version).toBe(
    previous.document_version + 1,
  )

  expect(candidate.document.metadata.docMetadata).toMatchObject({
    resumeId: 'resume',
    userId: 'user',
    createdAt: previous.metadata.docMetadata.createdAt,
  })

  const read = (data: string) =>
    Automerge.load<AutomergeResumeDocument>(decodeBase64ToBytes(data))

  const before = read(previous.document_data)
  const after = read(candidate.document.document_data)

  try {
    expect(before.basics.name).toBe('当前简历')
    expect(after.basics.name).toBe('历史版本')
    expect(Automerge.getHeads(after)).toEqual(candidate.document.heads)
    expect(Automerge.view(after, previous.heads).basics.name).toBe('当前简历')
    expect(after.templateBinding).toEqual(saved.templateBinding)
  } finally {
    Automerge.free(before)
    Automerge.free(after)
  }

  expect(db.rpc.mock.calls.map(([name]) => name)).toEqual([
    'get_automerge_snapshot',
    'get_automerge_snapshot',
  ])

  expect(db.from).not.toHaveBeenCalled()
})

it.each([
  ['other', 'user'],
  ['resume', 'another'],
])('恢复拒绝属于其他简历或其他账户的协作文档 %s %s', async (id, owner) => {
  result(null)

  const { document } = await prepareRestoreDocument(id, owner, original)

  result(document)

  await expect(prepareRestoreDocument('resume', 'user', saved)).rejects.toThrow(
    '与当前简历不符',
  )
})

it.each([null, '', []])(
  '已有文档缺少有效内容，禁止把它当成首次初始化 %#',
  async (value) => {
    result({ document_data: value })

    await expect(
      prepareRestoreDocument('resume', 'user', saved),
    ).rejects.toThrow('无法读取当前协作文档')
  },
)

it('恢复旧字段只写标准栏目，移除当前简历中历史版本没有的内容并切回指定模板', async () => {
  const before = {
    ...original,
    basics: { ...original.basics, extra: '当前内容' },
    work_experience: { items: [{ companyName: '现公司' }] },
    hobbies: { hobbies: [{ name: '当前爱好' }] },
  }

  result(null)

  const { document: prior } = await prepareRestoreDocument(
    'resume',
    'user',
    buildResumeSnapshot(before),
  )

  const legacy = {
    ...saved,
    workExperience: { items: [{ companyName: '原公司' }] },
    templateBinding: { ...saved.templateBinding, templateId: 'minimal' },
    ignored: '不得写入',
  }

  Reflect.deleteProperty(legacy, 'work_experience')
  Reflect.deleteProperty(legacy, 'hobbies')
  result(prior)

  const { document, snapshot } = await prepareRestoreDocument(
    'resume',
    'user',
    legacy,
  )

  const restored = Automerge.load<AutomergeResumeDocument>(
    decodeBase64ToBytes(document.document_data),
  )

  try {
    expect(restored.basics).not.toHaveProperty('extra')
    expect(restored.templateBinding).toEqual(legacy.templateBinding)
    expect(restored.work_experience.items[0].companyName).toBe('原公司')

    expect(
      restored.hobbies.hobbies.some((item) => item.name === '当前爱好'),
    ).toBe(false)

    for (const target of [snapshot, restored]) {
      expect(target).not.toHaveProperty('workExperience')
      expect(target).not.toHaveProperty('ignored')
    }
  } finally {
    Automerge.free(restored)
  }
})
