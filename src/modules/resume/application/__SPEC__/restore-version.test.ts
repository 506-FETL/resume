import { it, expect, vi } from 'vitest'
import type { ResumeHistoryVersionRow } from '../../contracts/history'
import { buildResumeSnapshot } from '../../domain/history/build-snapshot'
import { restoreVersion, type RestoreReceipt } from '../restore-version'

const templateBinding = {
  source: 'official',
  templateId: 'classic',
  templateVersion: 1,
}

const original = buildResumeSnapshot({ templateBinding })
const target = buildResumeSnapshot({ templateBinding, type: 'simple' })
const saved = buildResumeSnapshot({ templateBinding, type: 'modern' })
const now = '2026-12-22T10:00:00.000Z'

const input = {
  strategy: 'with_backup' as const,
  resumeId: 'r',
  currentUpdatedAt: now,
  currentSnapshot: original,
  operationId: crypto.randomUUID(),
  ownerId: 'owner',
  targetVersion: {
    id: 2,
    updated_at: now,
    version_no: 2,
    version_name: '初版',
    milestone_name: ' 投递 ',
    tags: ['准备'],
  },
}

function setup() {
  const record = {
    resume_id: 'r',
    display_name: '简历',
    type: saved.type,
    updated_at: now,
    description: null,
  }

  const row: ResumeHistoryVersionRow = {
    id: 3,
    version_no: 3,
    resume_id: 'r',
    version_name: null,
    milestone_name: null,
    user_id: 'owner',
    created_at: now,
    updated_at: now,
    source_type: 'autosave',
    status: 'frozen',
    description: null,
    tags: null,
    content_hash: null,
    base_updated_at: now,
    company_id: null,
    submitted_at: null,
    document_revision: 1,
    projection_reference_date: '2026-12-22',
    snapshot: original,
  }

  const commit = vi.fn<() => Promise<RestoreReceipt>>().mockResolvedValue({
    status: 'committed',
    current: record,
    backup: row,
    restored: { ...row, id: 4, version_no: 4, source_type: 'restore' },
  })

  const ports = {
    resolveBinding: vi.fn(),
    inspectResumeRestore: vi
      .fn<Parameters<typeof restoreVersion>[0]['inspectResumeRestore']>()
      .mockResolvedValue(null),
    readFrozenVersion: vi
      .fn<Parameters<typeof restoreVersion>[0]['readFrozenVersion']>()
      .mockResolvedValue({ ...input.targetVersion, snapshot: target }),
    createResumeSnapshotHash: vi.fn(
      async (snapshot: typeof saved) => snapshot.type,
    ),
    prepareRestore: vi.fn(async () => ({ snapshot: saved, commit })),
  }

  return { ports, commit, record }
}

it('备份和恢复只提交一次，采用实际准备的协作文档和数据库回执', async () => {
  const { ports, commit, record } = setup()
  const result = await restoreVersion(ports, input, vi.fn())

  expect(ports.inspectResumeRestore).not.toHaveBeenCalled()

  expect(ports.readFrozenVersion).toHaveBeenCalledWith('owner', 'r', 2)
  expect(ports.prepareRestore).toHaveBeenCalledWith('r', 'owner', target)

  expect(commit).toHaveBeenCalledExactlyOnceWith({
    operationId: input.operationId,
    target: { id: 2, version_no: 2, updated_at: now },
    currentUpdatedAt: now,
    contentHash: saved.type,
    backupHash: original.type,
  })

  expect(result).toMatchObject({
    status: 'committed',
    current: record,
    restored: { snapshot: saved },
    backup: { snapshot: original },
  })
})

it('已提交后目标被删除、改名或继续编辑，原回执优先且不重复提交', async () => {
  const { ports, commit } = setup()

  ports.readFrozenVersion.mockResolvedValue(null)
  ports.inspectResumeRestore.mockResolvedValueOnce({ status: 'replayed' })

  expect(await restoreVersion(ports, input, vi.fn())).toEqual({
    status: 'replayed',
  })

  expect(ports.inspectResumeRestore).toHaveBeenCalledWith(input)
  expect(ports.readFrozenVersion).toHaveBeenCalledOnce()
  expect(ports.prepareRestore).not.toHaveBeenCalled()
  expect(commit).not.toHaveBeenCalled()
})

it('无法确认原操作或账号变化时停止，不获取目标正文', async () => {
  const { ports } = setup()

  ports.inspectResumeRestore.mockResolvedValueOnce({
    status: 'unconfirmed',
    error: Error('断网'),
  })

  expect(
    await restoreVersion(ports, { ...input, verificationOnly: true }, vi.fn()),
  ).toMatchObject({
    status: 'unconfirmed',
  })

  const guard = vi
    .fn()
    .mockImplementationOnce(() => {})
    .mockImplementationOnce(() => {
      throw Error('切换')
    })

  await expect(
    restoreVersion(ports, { ...input, verificationOnly: true }, guard),
  ).rejects.toThrow('切换')

  expect(ports.readFrozenVersion).not.toHaveBeenCalled()
})

it.each([
  null,
  { ...input.targetVersion, updated_at: 'changed', snapshot: target },
])('未提交且目标不存在或修订过期，不能覆盖当前简历', async (row) => {
  const { ports, commit } = setup()

  ports.readFrozenVersion.mockResolvedValueOnce(row)

  expect(await restoreVersion(ports, input, vi.fn())).toMatchObject({
    status: 'rejected',
    reason: 'conflict',
  })

  expect(commit).not.toHaveBeenCalled()
})

it('事务冲突不宣称已备份，不备份不计算当前摘要，未确认时不认定已提交', async () => {
  const { ports, commit } = setup()

  const conflict = {
    status: 'rejected',
    reason: 'conflict',
    message: '版本变化',
  } as const

  commit.mockResolvedValueOnce(conflict)

  expect(
    await restoreVersion(
      ports,
      { ...input, currentContentHash: '已有' },
      vi.fn(),
    ),
  ).toEqual(conflict)

  expect(ports.createResumeSnapshotHash).toHaveBeenCalledOnce()

  expect(commit).toHaveBeenCalledWith(
    expect.objectContaining({ backupHash: '已有' }),
  )

  commit.mockResolvedValueOnce({ status: 'unconfirmed', error: Error('断网') })

  const { ownerId, resumeId, targetVersion, currentUpdatedAt } = input

  expect(
    await restoreVersion(
      ports,
      {
        ownerId,
        resumeId,
        targetVersion,
        currentUpdatedAt,
        operationId: crypto.randomUUID(),
        strategy: 'without_backup',
      },
      vi.fn(),
    ),
  ).toMatchObject({ status: 'unconfirmed' })

  expect(commit).toHaveBeenLastCalledWith(
    expect.objectContaining({ backupHash: null }),
  )

  expect(ports.createResumeSnapshotHash).toHaveBeenCalledTimes(2)
})

it('过期确认页只查询回执，尚未提交时不能准备正文或启动恢复事务', async () => {
  const { ports, commit } = setup()

  const {
    ownerId,
    resumeId,
    operationId,
    currentUpdatedAt,
    targetVersion,
    strategy,
  } = input

  const stale = {
    ownerId,
    resumeId,
    operationId,
    currentUpdatedAt,
    targetVersion,
    strategy,
    verificationOnly: true as const,
  }

  expect(await restoreVersion(ports, stale, vi.fn())).toMatchObject({
    status: 'rejected',
    reason: 'conflict',
  })

  ports.inspectResumeRestore.mockResolvedValueOnce({ status: 'replayed' })

  expect(await restoreVersion(ports, stale, vi.fn())).toEqual({
    status: 'replayed',
  })

  expect(ports.readFrozenVersion).not.toHaveBeenCalled()
  expect(ports.prepareRestore).not.toHaveBeenCalled()
  expect(commit).not.toHaveBeenCalled()
})

it('读取或准备恢复稿时切换账号，不能发出恢复写入', async () => {
  const { ports, commit } = setup()
  let current = true

  const guard = () => {
    if (!current) throw Error('账号已切换')
  }

  ports.readFrozenVersion.mockImplementationOnce(async () => {
    current = false

    return { ...input.targetVersion, snapshot: target }
  })

  await expect(restoreVersion(ports, input, guard)).rejects.toThrow(
    '账号已切换',
  )

  expect(ports.prepareRestore).not.toHaveBeenCalled()

  current = true

  ports.prepareRestore.mockImplementationOnce(async () => {
    current = false

    return { snapshot: saved, commit }
  })

  await expect(restoreVersion(ports, input, guard)).rejects.toThrow(
    '账号已切换',
  )

  expect(commit).not.toHaveBeenCalled()
})
