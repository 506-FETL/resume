import { beforeEach, expect, it, vi } from 'vitest'
import { planFieldEdits } from '@/modules/resume/domain/field-edits'
import { syncAutomergeDocument } from '../sync'
import { setLeaf } from '@/modules/resume/application/document/set-leaf'

const io = vi.hoisted(() => ({
  user: vi.fn(),
  row: vi.fn(),
  save: vi.fn(),
  destroy: vi.fn(),
  change: vi.fn(),
  initialize: vi.fn(),
}))

vi.mock('@/lib/transport/supabase/session', () => ({
  readSessionOwner: io.user,
}))

vi.mock('@/modules/resume/adapters/supabase/read-owned-row', () => ({
  readOwnedResumeRow: io.row,
}))

vi.mock('../read-snapshot', () => ({ readAutomergeSnapshot: vi.fn() }))

vi.mock('../manager', () => ({
  DocumentManager: class {
    initialize = io.initialize
    saveToSupabase = io.save
    change = io.change
    destroy = io.destroy
  },
}))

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

const sync = () => syncAutomergeDocument(async () => templateBinding, 'r', plan)
let document = { work_experience: work() }

beforeEach(() => {
  vi.clearAllMocks()
  io.user.mockResolvedValue({ id: 'owner' })
  io.row.mockResolvedValue(row)
  document = { work_experience: work() }
  io.initialize.mockResolvedValue({ doc: () => document })
  io.change.mockImplementation((fn) => fn(document))
})

it('同一条目对应的文档和配置一起更新，写入时附带最近的时间戳', async () => {
  io.row.mockResolvedValueOnce({
    ...row,
    template_binding: null,
    updated_at: 'old',
  })

  const result = await sync()

  expect(io.row).toHaveBeenCalledTimes(2)

  expect(io.row).toHaveBeenCalledWith(
    'r',
    'owner',
    'updated_at,template_binding,work_experience',
  )

  expect(result.work_experience).toMatchObject(work('前端开发'))
  expect(document.work_experience).toMatchObject(work('前端开发'))

  expect(io.save).toHaveBeenCalledWith(expect.anything(), {
    config: result,
    expectedUpdatedAt: 'time',
  })

  expect(io.destroy).toHaveBeenCalledOnce()
})

it('已生效的修改不重复保存，空路径不会替换根节点', async () => {
  document.work_experience = work('前端开发')
  io.row.mockResolvedValueOnce({ ...row, ...document })
  await sync()
  expect(io.save).not.toHaveBeenCalled()
  setLeaf(document, [], null)
  expect(document.work_experience).toEqual(work('前端开发'))
})

it('时间戳、条目身份、显隐和原文有变均阻断写入，所有失败释放管理器', async () => {
  io.row.mockResolvedValueOnce({ ...row, updated_at: 42 })
  await expect(sync()).rejects.toThrow('更新记录')
  document.work_experience = work('开发', 'b')
  await expect(sync()).rejects.toThrow('经历已变化')
  document.work_experience = work('开发', 'a', true)
  await expect(sync()).rejects.toThrow('经历已变化')
  document.work_experience = work('自行修改')
  await expect(sync()).rejects.toThrow('字段已发生变化')
  expect(io.change).not.toHaveBeenCalled()
  expect(io.save).not.toHaveBeenCalled()
  expect(io.destroy).toHaveBeenCalledTimes(4)
})

it('未登录时拒绝写入建议，不能创建编辑会话', async () => {
  io.user.mockResolvedValueOnce(null)

  await expect(sync()).rejects.toThrow('用户未登录')

  expect(io.initialize).not.toHaveBeenCalled()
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

  await expect(
    syncAutomergeDocument(async () => templateBinding, 'r', plan, commit),
  ).rejects.toThrow('登记失败')

  expect(io.save).toHaveBeenCalledExactlyOnceWith(
    expect.anything(),
    expect.objectContaining({ commit, expectedUpdatedAt: 'time' }),
  )

  expect(io.destroy).toHaveBeenCalledOnce()
})
