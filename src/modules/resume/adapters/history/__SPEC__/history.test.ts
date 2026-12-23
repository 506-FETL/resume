import { it, expect, vi, afterEach } from 'vitest'
import {
  db,
  result,
  notify,
} from '../../../../../lib/transport/supabase/__SPEC__/query-client'
import { listResumeHistoryShareOptions } from '../../supabase/catalog/versions'
import * as mutations from '../mutations'
import * as versions from '../queries/versions'

afterEach(() => {
  vi.unstubAllGlobals()
})

const id = crypto.randomUUID()
const version = { id: 7, snapshot: { text: '归档' } }

it('只确认有效的版本号，冻结正文不因元数据修改而改变，删除同步评论并广播', async () => {
  result(0)

  await expect(mutations.createNextResumeVersion(id, null)).rejects.toThrow(
    '结果无效',
  )

  expect(notify).not.toHaveBeenCalled()
  result('7')
  expect(await mutations.createNextResumeVersion(id, '  归档  ')).toBe(7)

  expect(db.rpc).toHaveBeenLastCalledWith('create_next_resume_version', {
    p_resume_id: id,
    p_version_name: '归档',
  })

  result({ id: 7 })

  const saved = await mutations.createResumeHistoryVersion({
    resume_id: id,
    snapshot: version.snapshot,
  })

  expect(saved.snapshot).toBe(version.snapshot)

  expect(db.insert).toHaveBeenCalledWith(
    expect.objectContaining({ status: 'frozen', source_type: 'manual' }),
  )

  result(version)
  await mutations.updateResumeHistoryVersion(7, { version_name: '更新' })
  expect(db.update.mock.calls[0][0]).not.toHaveProperty('snapshot')

  const send = vi.fn(),
    close = vi.fn()

  vi.stubGlobal(
    'BroadcastChannel',
    class {
      postMessage = send
      close = close
    },
  )

  result(null)
  await mutations.deleteResumeHistoryVersion(7)

  expect(db.rpc).toHaveBeenLastCalledWith(
    'delete_resume_history_version_with_comments',
    { p_history_version_id: 7 },
  )

  expect(send).toHaveBeenCalledWith({
    type: 'history-version-deleted',
    historyVersionId: 7,
  })

  expect(close).toHaveBeenCalledOnce()
})

it('历史列表和分享选项不取快照，恢复和快照读取同时约束简历与冻结状态', async () => {
  for (const load of [
    versions.listResumeVersions,
    listResumeHistoryShareOptions,
    versions.listResumeHistoryVersionSummaries,
  ]) {
    result([version])
    expect(await load(id)).toEqual([version])
    expect(db.select.mock.calls.at(-1)![0]).not.toContain('snapshot')
  }

  result(version)
  await versions.getFrozenVersionForRestore(id, 7)
  result(version)

  expect(await versions.getResumeHistoryVersionSnapshot(7, id)).toEqual(
    version.snapshot,
  )

  expect(db.eq.mock.calls.slice(-4)).toEqual([
    ['id', 7],
    ['user_id', 'owner'],
    ['resume_id', id],
    ['status', 'frozen'],
  ])
})

it('分享读取保留版本正文和修订信息，同时限定用户、简历与版本', async () => {
  const release = {
    ...version,
    resume_id: id,
    document_revision: 4,
    projection_reference_date: '2026-12-23',
  }

  result(release)

  expect(await versions.getResumeVersionForShare(id, 7)).toEqual(release)

  expect(db.eq.mock.calls).toEqual([
    ['id', 7],
    ['resume_id', id],
    ['user_id', 'owner'],
  ])

  const fields = db.select.mock.calls[0][0]
    .split(',')
    .map((field: string) => field.trim())

  expect(fields).toEqual(
    expect.arrayContaining([
      'snapshot',
      'document_revision',
      'projection_reference_date',
    ]),
  )
})
