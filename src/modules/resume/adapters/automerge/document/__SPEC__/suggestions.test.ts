import { beforeEach, expect, it, vi } from 'vitest'
import { planFieldEdits } from '@/modules/resume/domain/field-edits'
import { syncAutomergeDocument } from '../sync'
import { setLeaf } from '@/modules/resume/application/document/set-leaf'

const io = vi.hoisted(() => ({
  user: vi.fn(),
  row: vi.fn(),
  save: vi.fn(),
  snapshot: vi.fn(),
}))

vi.mock('@/modules/identity/store/account', () => ({
  accountIdentity: { getState: io.user },
}))

vi.mock('@/modules/resume/adapters/supabase/read-owned-row', () => ({
  readOwnedResumeRow: io.row,
}))

vi.mock('../read-snapshot', () => ({ readAutomergeSnapshot: io.snapshot }))

vi.mock('@/modules/resume/adapters/supabase/document', () => ({
  saveResumeDocument: io.save,
}))

import { next as Automerge } from '@automerge/automerge'
import { decodeBase64ToBytes } from '../../shared/utils'

type Work = ReturnType<typeof work>

const document = (section: Work = work()) => {
  const doc = Automerge.from({ work_experience: section, templateBinding })

  try {
    return {
      document_data: Automerge.save(doc),
      heads: Automerge.getHeads(doc),
    }
  } finally {
    Automerge.free(doc)
  }
}

const templateBinding = {
  source: 'official' as const,
  templateId: 'minimal',
  templateVersion: 1,
}

const plan = planFieldEdits([
  {
    path: 'work_experience.items.0.position',
    before: '开发',
    after: '前端开发',
    expectedEntryId: 'a',
  },
])

const work = (position = '开发', entryId = 'a', hidden = false) => ({
  items: [{ position, entryId, hidden }],
})

const row = {
  template_binding: templateBinding,
  updated_at: 'time',
  work_experience: work(),
}

const sync = () => syncAutomergeDocument('r', plan)

beforeEach(() => {
  vi.clearAllMocks()
  io.user.mockReturnValue({ userId: 'owner' })
  io.save.mockResolvedValue({})
  io.row.mockResolvedValue(row)
  io.snapshot.mockResolvedValue(document())
})

it('纯内存修改文档，按原版本同时保存正文、配置和报告进度', async () => {
  const progress = { high: [], medium: [], low: [] }

  io.save.mockResolvedValueOnce({ progress })

  const previous = document()

  io.snapshot.mockResolvedValueOnce(previous)

  const result = await sync()

  expect(io.row).toHaveBeenCalledOnce()
  expect(result.patch.work_experience).toMatchObject(work('前端开发'))
  expect(result.progress).toEqual(progress)

  expect(io.save).toHaveBeenCalledExactlyOnceWith(
    'r',
    'owner',
    expect.anything(),
    previous.heads,
    { config: result.patch, expectedUpdatedAt: 'time' },
  )

  const next = Automerge.load<{ work_experience: Work }>(
    decodeBase64ToBytes(io.save.mock.calls[0][2].document_data),
  )

  try {
    expect(next.work_experience).toMatchObject(work('前端开发'))

    expect(Automerge.view(next, previous.heads).work_experience).toMatchObject(
      work(),
    )
  } finally {
    Automerge.free(next)
  }
})

it('从未打开的简历只保存一次，保留其他栏目和模板', async () => {
  io.snapshot.mockResolvedValueOnce(null)
  io.row.mockResolvedValue({ ...row, basics: { name: '姓名' } })
  await sync()

  expect(io.save).toHaveBeenCalledExactlyOnceWith(
    'r',
    'owner',
    expect.anything(),
    null,
    expect.anything(),
  )

  const next = Automerge.load(
    decodeBase64ToBytes(io.save.mock.calls[0][2].document_data),
  )

  try {
    expect(next).toMatchObject({
      work_experience: work('前端开发'),
      basics: { name: '姓名' },
      templateBinding,
    })
  } finally {
    Automerge.free(next)
  }
})

it('已生效的修改不重复保存，空路径不会替换根节点', async () => {
  io.snapshot.mockResolvedValueOnce(document(work('前端开发')))
  io.row.mockResolvedValueOnce({ ...row, work_experience: work('前端开发') })
  await sync()
  expect(io.save).not.toHaveBeenCalled()

  const target = { ...row }

  setLeaf(target, [], null)
  expect(target).toEqual(row)
})

it('时间戳、条目身份、显隐和原文有变均阻断写入', async () => {
  io.row.mockResolvedValueOnce({ ...row, updated_at: 42 })
  await expect(sync()).rejects.toThrow('更新记录')
  io.snapshot.mockResolvedValueOnce(document(work('开发', 'b')))
  await expect(sync()).rejects.toThrow('经历已变化')
  io.snapshot.mockResolvedValueOnce(document(work('开发', 'a', true)))
  await expect(sync()).rejects.toThrow('经历已变化')
  io.snapshot.mockResolvedValueOnce(document(work('自行修改')))
  await expect(sync()).rejects.toThrow('字段已发生变化')
  expect(io.save).not.toHaveBeenCalled()
})

it('未登录时拒绝读取和写入建议', async () => {
  io.user.mockReturnValueOnce({ userId: null })
  await expect(sync()).rejects.toThrow('用户未登录')
  expect(io.snapshot).not.toHaveBeenCalled()
})

it('自定义信息只匹配原位置的唯一标签，等值换序或重名时不修改', () => {
  const { pending } = planFieldEdits([
    {
      path: 'basics.customFields[0].value',
      expectedFieldLabel: '主页',
      before: '地址',
      after: '新地址',
    },
  ])

  const check = (labels: string[]) =>
    pending({
      basics: {
        customFields: labels.map((label) => ({ label, value: '地址' })),
      },
    })

  expect(check(['主页', '作品'])).toHaveLength(1)
  expect(() => check(['作品', '主页'])).toThrow('已变化')
  expect(() => check(['主页', '主页'])).toThrow('已变化')
})

it('报告待办和正文沿用同一个保存步骤，失败不得再走普通保存', async () => {
  const commit = vi.fn()

  io.save.mockRejectedValueOnce(Error('登记失败'))

  await expect(syncAutomergeDocument('r', plan, commit)).rejects.toThrow(
    '登记失败',
  )

  expect(io.save).toHaveBeenCalledExactlyOnceWith(
    'r',
    'owner',
    expect.anything(),
    expect.any(Array),
    expect.objectContaining({ commit, expectedUpdatedAt: 'time' }),
  )
})
