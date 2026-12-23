import { beforeEach, expect, it, vi } from 'vitest'
import type { Suggestion } from '@/modules/optimization/contracts/ats'
import { buildResumeSnapshot } from '@/modules/resume/domain/history/build-snapshot'
import {
  replaceAutomergeDocumentSnapshot,
  syncAutomergeDocument,
} from '../sync'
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

vi.mock('../manager', () => ({
  DocumentManager: class {
    initialize = io.initialize
    saveToSupabase = io.save
    change = io.change
    destroy = io.destroy
  },
}))

const templateBinding = {
  source: 'official',
  templateId: 'minimal',
  templateVersion: 1,
}

const change: Suggestion & { expectedEntryId: string } = {
  kind: 'replace_value',
  valueType: 'string',
  locate: {
    path: 'work_experience.items.0.position',
    sectionLabel: '工作经历',
    fieldLabel: '职位',
    itemLabel: null,
  },
  before: '开发',
  after: '前端开发',
  reason: '明确职责',
  fixed: false,
  expectedEntryId: 'a',
}

const work = (position = '开发', entryId = 'a', hidden = false) => ({
  items: [{ position, entryId, hidden }],
})

const row = {
  template_binding: templateBinding,
  updated_at: 'time',
  work_experience: work(),
}

const sync = () => syncAutomergeDocument('r', [change])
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

it('未登录时拒绝恢复整份简历', async () => {
  io.user.mockResolvedValueOnce(null)

  await expect(
    replaceAutomergeDocumentSnapshot(
      'r',
      buildResumeSnapshot({ templateBinding }),
      null,
    ),
  ).rejects.toThrow('用户未登录')

  expect(io.initialize).not.toHaveBeenCalled()
})
