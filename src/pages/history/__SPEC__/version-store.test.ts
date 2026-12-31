// @vitest-environment jsdom
import { beforeEach, afterEach, expect, test } from 'vitest'
import { renderHook, waitFor, cleanup, act } from '@testing-library/react'
import {
  db,
  id,
  setupDB,
  first,
  version,
  record,
  oldSnapshot,
  switchAccount,
} from './records'
import { snapshotQuery } from '@/modules/template/application/history-snapshot'
import { useHistoryData } from '../store'
import { DEFAULT_VERSION_FILTER as all } from '../filter'
import { createMetadataDraft } from '../utils/metadata'
import { ResumeNotFoundError } from '@/modules/resume/contracts/identity'
import { jobSummaryQuery } from '../store/options'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import { timelineQuery, preloadHistory } from '../store/queries'
import { notifyResumeReadChanged } from '@/modules/resume/application/read-events'
import { resumeChanges } from '@/modules/resume/application/changes'

const snapshot = (n: number) => snapshotQuery('owner', id, n)
const draft = () => ({ ...createMetadataDraft(), versionName: '投递版' })

beforeEach(() => {
  setupDB()
  switchAccount('owner')
  client.clear()
})

afterEach(() => cleanup())

async function open() {
  await preloadHistory('owner', id)

  return renderHook(() => useHistoryData('owner', id)).result
}

test('当前简历和时间线分别失败后可以单独重试，确认为已删除就不再展示旧内容', async () => {
  db.resume.mockRejectedValueOnce(Error('简历读取失败'))
  db.timeline.mockRejectedValueOnce(Error('时间线读取失败'))

  const { result } = renderHook(() => useHistoryData('owner', id))

  await waitFor(() =>
    expect(result.current).toMatchObject({
      currentResumeError: '简历读取失败',
      versionsError: '时间线读取失败',
    }),
  )

  await result.current.reloadVersions()
  await waitFor(() => expect(result.current.versionTotal).toBe(3))
  expect(db.resume).toHaveBeenCalledOnce()
  await result.current.reloadCurrentResume()

  await waitFor(() =>
    expect(result.current.currentResume?.displayName).toBe('开发简历'),
  )

  db.resume.mockRejectedValueOnce(new ResumeNotFoundError())
  await result.current.reloadCurrentResume()
  await waitFor(() => expect(result.current.currentResumeMissing).toBe(true))
  expect(result.current.currentResume).toBeNull()
})

test('路由预取复用请求，其他页面保存简历或版本后重新读取', async () => {
  await Promise.all([preloadHistory('owner', id), preloadHistory('owner', id)])
  expect(db.resume).toHaveBeenCalledOnce()
  expect(db.timeline).toHaveBeenCalledOnce()
  notifyResumeReadChanged(id)
  await preloadHistory('owner', id)
  expect(db.resume).toHaveBeenCalledTimes(2)
  resumeChanges.publish('owner', 'version')
  await preloadHistory('owner', id)
  expect(db.timeline).toHaveBeenCalledTimes(2)
})

test('同一关键词合并请求，版本正文按账号和版本隔离，读取失败可重试', async () => {
  await Promise.all(
    ['Aa', ' aa '].map((keyword) =>
      client.fetchQuery(timelineQuery('owner', id, { ...all, keyword })),
    ),
  )

  expect(db.timeline).toHaveBeenCalledOnce()
  db.snapshot.mockRejectedValueOnce(Error('读取失败'))
  await expect(client.fetchQuery(snapshot(2))).rejects.toThrow('读取失败')

  const read = () => client.fetchQuery(snapshot(2))
  const [a, b] = await Promise.all([read(), read()])

  expect(a).toBe(b)
  expect(await read()).toBe(a)
  expect(db.snapshot).toHaveBeenCalledTimes(2)

  expect(
    client.getQueryData(snapshotQuery('other', id, 2).queryKey),
  ).toBeUndefined()
})

test('未确认版本保存后重试，沿用同一操作号且不重复创建', async () => {
  const result = await open()

  db.create.mockRejectedValueOnce(Error('断网')).mockResolvedValueOnce({
    ...version(4),
    snapshot: result.current.currentResume?.snapshot,
    replayed: true,
  })

  await act(async () => {
    await result.current.saveCurrentVersion(draft())
  })

  await act(async () => {
    await result.current.saveCurrentVersion(draft())
  })

  const ids = db.create.mock.calls.map(([input]) => input.operation_id)

  expect(ids).toEqual([expect.any(String), ids[0]])
  expect(client.getQueryData(snapshot(4).queryKey)).toBeUndefined()
  expect(await client.fetchQuery(snapshot(4))).toEqual(oldSnapshot)
})

test('同一份正文不重复保存，切号后不再提交旧简历', async () => {
  const result = await open()
  const content_hash = result.current.currentResume?.contentHash

  db.timeline.mockResolvedValueOnce({
    ...first,
    latest: { ...version(4), content_hash },
    total: 4,
  })

  await act(async () => {
    await result.current.saveCurrentVersion(draft())
  })

  await waitFor(() => expect(result.current.versionTotal).toBe(4))

  await act(async () => {
    await result.current.saveCurrentVersion(draft())
  })

  expect(db.create).toHaveBeenCalledOnce()
  expect(db.toast.info).toHaveBeenCalledWith('内容没有变化，已是最新版本')
  switchAccount('other')

  await act(async () => {
    await result.current.deleteVersion(version(2))
  })

  expect(db.remove).not.toHaveBeenCalled()
})

test('编辑版本信息无变更不写库，提交失败可保留原记录并重试', async () => {
  const result = await open()
  const original = result.current.timelineVersions[1]

  await result.current.updateVersionMetadata(
    original,
    createMetadataDraft(original),
  )

  expect(db.update).not.toHaveBeenCalled()
  db.update.mockRejectedValueOnce(Error('版本信息已变化'))

  await act(async () => {
    await result.current.updateVersionMetadata(original, draft())
  })

  expect(result.current.timelineVersions[1]).toEqual(original)
  expect(result.current.savingMetadata).toBe(false)
  expect(db.timeline).toHaveBeenCalledOnce()
})

function selection() {
  return {
    resumeId: id,
    versionId: 2,
    operationId: crypto.randomUUID(),
    revision: record.updated_at,
  }
}

test('确认失败后按原操作重试，恢复与备份只使用事务已确认的正文', async () => {
  const result = await open()
  const target = selection()
  const restore = () => result.current.restoreVersion(target, 'with_backup')

  db.restore.mockResolvedValueOnce({
    status: 'unconfirmed',
    error: Error('待核实'),
  })

  await act(async () => {
    expect(await restore()).toBeNull()
  })

  expect(result.current.restoring).toBe(false)
  expect(result.current.versionTotal).toBe(3)

  db.restore.mockImplementationOnce(async (input) => ({
    status: 'committed',
    current: { ...record, display_name: '恢复简历' },
    restored: { ...version(5), snapshot: oldSnapshot },
    backup: { ...version(4), snapshot: input.currentSnapshot },
  }))

  db.timeline.mockResolvedValueOnce({
    items: [version(5), version(4)],
    latest: version(5),
    total: 5,
  })

  await act(async () => {
    expect(await restore()).toBe(true)
  })

  await waitFor(() => expect(result.current.versionTotal).toBe(5))
  expect(db.snapshot).not.toHaveBeenCalled()

  expect(db.restore.mock.calls.map(([input]) => input.operationId)).toEqual([
    target.operationId,
    target.operationId,
  ])

  expect(result.current.currentResume?.displayName).toBe('恢复简历')
  expect(result.current.currentResume?.snapshot.basics.name).toBe('历史姓名')

  expect(client.getQueryData(snapshot(4).queryKey)?.basics.name).toBe(
    '当前姓名',
  )
})

test('恢复回执重放时重新读取后续编辑，保留最新正文', async () => {
  const result = await open()

  db.resume.mockResolvedValueOnce({ ...record, basics: { name: '后来编辑' } })

  await act(async () => {
    await result.current.restoreVersion(selection(), 'without_backup')
  })

  await waitFor(() =>
    expect(result.current.currentResume?.snapshot.basics.name).toBe('后来编辑'),
  )

  expect(db.resume).toHaveBeenCalledTimes(2)
})

test('删除末页唯一版本后清除正文并回到上一页', async () => {
  const result = await open()

  act(() => result.current.showVersionPage(all, 1))
  await waitFor(() => expect(result.current.timelineVersions[0]?.id).toBe(1))
  await client.fetchQuery(snapshot(1))

  db.timeline
    .mockResolvedValueOnce({ total: 2, items: [], latest: version(3) })
    .mockResolvedValueOnce({ ...first, total: 2 })

  await act(async () => {
    await result.current.deleteVersion(version(1))
  })

  await waitFor(() => expect(result.current.versionPage).toBe(0))
  expect(client.getQueryData(snapshot(1).queryKey)).toBeUndefined()
  expect(result.current.timelineVersions.map((r) => r.id)).toEqual([3, 2])
})

test('岗位读取合并在途，失败重试后命中缓存', async () => {
  db.jobs.mockRejectedValueOnce(new Error('读取失败'))

  const query = jobSummaryQuery('owner', 'company')

  await expect(
    Promise.all([client.fetchQuery(query), client.fetchQuery(query)]),
  ).rejects.toThrow('读取失败')

  expect(db.jobs).toHaveBeenCalledTimes(1)
  await client.fetchQuery(query)
  await client.fetchQuery(query)
  expect(db.jobs).toHaveBeenCalledTimes(2)
})
