import { it, expect, vi } from 'vitest'
import type {
  CreateResumeHistoryVersionInput,
  ResumeHistoryVersionRow,
} from '../../contracts/history'
import { buildResumeSnapshot } from '../../domain/history/build-snapshot'
import { restoreVersion } from '../restore-version'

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
  targetSnapshot: target,
  targetVersion: {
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

  const ports = {
    createResumeHistoryVersion: vi.fn(
      async (version: CreateResumeHistoryVersionInput) => ({
        ...row,
        snapshot: version.snapshot,
      }),
    ),
    createResumeSnapshotHash: vi.fn(
      async (snapshot: typeof saved) => snapshot.type,
    ),
    replaceSnapshot: vi.fn(async () => ({ snapshot: saved, record })),
  }

  const progress = { backupSaved: vi.fn(), currentSaved: vi.fn() }

  return { ports, progress, record }
}

it('先创建当前稿备份，恢复记录和回调使用实际保存的快照', async () => {
  const { ports, progress, record } = setup()
  const version = await restoreVersion(ports, input, progress)

  expect(ports.createResumeHistoryVersion).toHaveBeenNthCalledWith(
    1,
    expect.objectContaining({
      source_type: 'autosave',
      snapshot: original,
      content_hash: original.type,
    }),
  )

  expect(progress.backupSaved).toHaveBeenCalledBefore(ports.replaceSnapshot)
  expect(ports.replaceSnapshot).toHaveBeenCalledWith('r', target, now)
  expect(progress.currentSaved).toHaveBeenCalledWith(record, saved, saved.type)

  expect(ports.createResumeHistoryVersion).toHaveBeenNthCalledWith(
    2,
    expect.objectContaining({
      source_type: 'restore',
      snapshot: saved,
      content_hash: saved.type,
      milestone_name: '投递',
    }),
  )

  expect(version.snapshot).toBe(saved)
})

it('恢复冲突时保留已落库的备份，未备份直接向上返回冲突', async () => {
  const { ports, progress } = setup()
  const conflict = new Error('版本冲突')

  ports.replaceSnapshot.mockRejectedValue(conflict)

  await expect(
    restoreVersion(ports, { ...input, currentContentHash: '已有' }, progress),
  ).rejects.toThrow('恢复前备份已保留。版本冲突')

  expect(ports.createResumeSnapshotHash).not.toHaveBeenCalled()
  expect(progress.backupSaved).toHaveBeenCalledOnce()
  expect(progress.currentSaved).not.toHaveBeenCalled()

  await expect(
    restoreVersion(ports, { ...input, strategy: 'without_backup' }),
  ).rejects.toBe(conflict)

  expect(ports.createResumeHistoryVersion).toHaveBeenCalledOnce()
})

it('正文恢复后记录写入失败，仍确认正文已更新', async () => {
  const { ports, progress } = setup()

  ports.createResumeHistoryVersion.mockRejectedValueOnce(new Error('写入失败'))

  await expect(
    restoreVersion(
      ports,
      {
        ...input,
        strategy: 'without_backup',
        targetVersion: {
          ...input.targetVersion,
          version_name: null,
          tags: null,
        },
      },
      progress,
    ),
  ).rejects.toThrow('正文已恢复')

  expect(progress.currentSaved).toHaveBeenCalledOnce()
  expect(progress.backupSaved).not.toHaveBeenCalled()
})
