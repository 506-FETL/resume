import { beforeEach, expect, it, vi } from 'vitest'
import {
  db,
  changed,
  reject,
  result,
  user,
} from '@/lib/transport/supabase/__SPEC__/query-client'
import { registerRichTextSession } from '../../../application/document/rich-text-session'
import { buildResumeSnapshot } from '../../../domain/history/build-snapshot'
import { prepareRestore, readFrozenVersion } from '../restore'
import { versionRow } from './fixtures'

const prepareDocument = vi.hoisted(() => vi.fn())

vi.mock('../../automerge/document/sync', () => ({
  prepareRestoreDocument: prepareDocument,
}))

const owner = crypto.randomUUID()
const resume = crypto.randomUUID()
const target = { ...versionRow(resume), user_id: owner }

const photo = {
  width: 60,
  height: 80,
  dataUrl: 'data:image/jpeg;base64,/9j/wAAICABQADwB/9oAAv/Z',
}

const snapshot = buildResumeSnapshot({
  templateBinding: {
    source: 'official',
    templateId: 'default',
    templateVersion: 1,
  },
  basics: { name: '测试', photo },
})

const command = {
  operationId: crypto.randomUUID(),
  target,
  currentUpdatedAt: '2026-12-17T00:00:00Z',
  contentHash: '正文',
  backupHash: '备份',
}

const current = {
  resume_id: resume,
  display_name: '恢复后简历',
  updated_at: '2026-12-20T00:00:00Z',
  description: null,
  type: 'default',
}

const restored = {
  ...target,
  id: 9,
  version_no: 5,
  source_type: 'restore',
  content_hash: command.contentHash,
}

const backup = {
  ...target,
  id: 8,
  version_no: 4,
  source_type: 'autosave',
  content_hash: command.backupHash,
}

const receipt = {
  operation_id: command.operationId,
  resume_id: resume,
  target_id: target.id,
  target_no: target.version_no,
  replayed: false,
  current,
  restored,
  backup,
}

beforeEach(() => {
  db.auth.getSession.mockResolvedValue(user(owner))

  prepareDocument.mockResolvedValue({
    snapshot,
    document: { document_data: '协作稿' },
    expectedHeads: ['原基线'],
  })
})

it('恢复只提交已准备的协作稿和原版本依据，投影不重复传照片', async () => {
  const prepared = await prepareRestore(resume, owner, snapshot)

  result(receipt)

  await expect(prepared.commit(command)).resolves.toMatchObject({
    status: 'committed',
    current,
    backup,
    restored,
  })

  expect(prepareDocument).toHaveBeenCalledExactlyOnceWith(
    resume,
    owner,
    snapshot,
  )

  expect(db.rpc).toHaveBeenCalledExactlyOnceWith('restore_resume_version', {
    p_owner: owner,
    p_resume_id: resume,
    p_operation: command.operationId,
    p_target_id: target.id,
    p_target_revision: target.updated_at,
    p_target_no: target.version_no,
    p_expected_revision: command.currentUpdatedAt,
    p_with_backup: true,
    p_document: { document_data: '协作稿' },
    p_expected_heads: ['原基线'],
    p_snapshot: { ...snapshot, basics: { name: '测试' } },
    p_content_hash: command.contentHash,
    p_backup_hash: command.backupHash,
  })

  expect(prepared.snapshot.basics.photo).toEqual(photo)
  expect(changed).toHaveBeenCalledWith(resume)
})

it.each([
  ['PS409', 'conflict'],
  ['40001', 'conflict'],
  ['42501', 'denied'],
  ['22023', 'invalid'],
])('恢复被数据库明确拒绝 %s 时不刷新，也不自动补写', async (code, reason) => {
  const prepared = await prepareRestore(resume, owner, snapshot)

  reject('数据库拒绝', { code })

  await expect(prepared.commit(command)).resolves.toMatchObject({
    status: 'rejected',
    reason,
  })

  expect(changed).not.toHaveBeenCalled()
  expect(db.rpc).toHaveBeenCalledOnce()
})

it.each([
  ['操作号不符', { operation_id: crypto.randomUUID() }],
  [
    '恢复稿错属其他账号',
    { restored: { ...restored, user_id: crypto.randomUUID() } },
  ],
  ['缺少指定备份', { backup: null }],
  ['备份正文不符', { backup: { ...backup, content_hash: '其他正文' } }],
  ['当前简历不符', { current: { ...current, resume_id: crypto.randomUUID() } }],
] as const)(
  '%s 的恢复回执不作为已提交，也不擅自重试',
  async (_label, patch) => {
    const prepared = await prepareRestore(resume, owner, snapshot)

    result({ ...receipt, ...patch })

    await expect(prepared.commit(command)).resolves.toMatchObject({
      status: 'unconfirmed',
    })

    expect(db.rpc).toHaveBeenCalledOnce()
  },
)

it('恢复冲突时继续协作，确认提交后才丢弃旧镜像', async () => {
  const end = vi.fn().mockResolvedValue(undefined)

  const unregister = registerRichTextSession({
    resumeId: resume,
    end,
    flush: vi.fn(),
    disconnect: vi.fn(),
  })

  try {
    const prepared = await prepareRestore(resume, owner, snapshot)

    reject('版本冲突', { code: 'PS409' })
    expect((await prepared.commit(command)).status).toBe('rejected')
    expect(end).not.toHaveBeenCalled()

    result(receipt)
    expect((await prepared.commit(command)).status).toBe('committed')
    expect(end).toHaveBeenCalledExactlyOnceWith(true)
  } finally {
    unregister()
  }
})

it('读取冻结版本按指定账号和简历筛选，不重复读取会话', async () => {
  const row = {
    id: target.id,
    version_no: target.version_no,
    updated_at: target.updated_at,
    snapshot,
  }

  result(row)
  expect(await readFrozenVersion(owner, resume, target.id)).toEqual(row)

  expect(db.eq.mock.calls).toEqual([
    ['user_id', owner],
    ['resume_id', resume],
    ['id', target.id],
    ['status', 'frozen'],
  ])

  expect(db.auth.getSession).not.toHaveBeenCalled()
})
