import { workspaceQueryClient } from '@/lib/data/query-client'
import { expect, it, vi } from 'vitest'
import { subscribeResumeReadChanges } from '@/modules/resume/application/read-events'
import { saveResumeDocument } from '@/modules/resume/adapters/supabase/document'
import { versionRow } from '@/modules/resume/adapters/history/__SPEC__/fixtures'
import { createResumeHistoryVersion } from '@/modules/resume/adapters/history/mutations'
import { projectWorkspaceChanges } from '@/app/runtime/workspace/project-changes'
import { resumeChanges } from '@/modules/resume/application/changes'

const { rpc, insert } = vi.hoisted(() => ({ rpc: vi.fn(), insert: vi.fn() }))

vi.mock('@/lib/transport/supabase/client', () => ({
  default: { rpc, from: () => ({ insert }) },
}))

vi.mock('@/modules/identity/store/account', () => ({
  accountIdentity: { getState: () => ({ userId: 'a' }) },
}))

it('保存回执不受首个订阅者抛错或异步拒绝影响', async () => {
  const data = {
    resume_id: 'r',
    display_name: '标题',
    description: null,
    type: 'default',
    updated_at: '2026-12-22T00:00:00Z',
  }

  rpc.mockResolvedValue({ data, error: null })

  const next = vi.fn()

  const stop = [
    subscribeResumeReadChanges(() => {
      throw new Error('read')
    }),
    subscribeResumeReadChanges(async () => {
      throw new Error('async')
    }),
    subscribeResumeReadChanges(next),
  ]

  try {
    const saved = await saveResumeDocument(
      'r',
      'a',
      { document_data: 'doc', heads: ['h'], document_version: 1, metadata: {} },
      null,
      { config: { basics: {} } },
    )

    expect(saved).toMatchObject(data)
    expect(rpc).toHaveBeenCalledOnce()

    expect(next).toHaveBeenCalledWith('r', {
      owner: 'a',
      label: {
        resume_id: 'r',
        display_name: '标题',
        updated_at: data.updated_at,
      },
    })
  } finally {
    stop.forEach((off) => off())
  }
})

it('冻结后工作台监听失败不会吞掉版本号、跳过后续刷新或再次插入', async () => {
  rpc.mockClear()

  rpc.mockImplementationOnce(async (_, params) => ({
    data: {
      operation_id: params.p_operation,
      resume_id: 'r',
      kind: 'manual',
      active_id: null,
      replayed: false,
      version: {
        ...versionRow('r'),
        user_id: 'a',
        projection_reference_date: params.p_command.projection_reference_date,
      },
    },
  }))

  const next = vi.fn()

  const stop = [
    projectWorkspaceChanges(),
    resumeChanges.subscribe(() => {
      throw new Error('projection')
    }),
    resumeChanges.subscribe(next),
  ]

  try {
    const saved = await createResumeHistoryVersion({
      resume_id: 'r',
      snapshot: { text: '已保存' },
    })

    expect(saved.id).toBe(7)
    expect(rpc.mock.calls.at(-1)?.[1].p_operation).toEqual(expect.any(String))
    expect(rpc).toHaveBeenCalledOnce()
    expect(insert).not.toHaveBeenCalled()
    expect(next).toHaveBeenCalledWith('a', 'version')
  } finally {
    stop.forEach((off) => off())
  }
})

it('未打开岗位时删除简历，旧岗位引用和列表都要重新读取', async () => {
  const stop = projectWorkspaceChanges()
  const keys = ['job-context', 'tracker-pages', 'tracker-board-head']

  for (const key of keys)
    workspaceQueryClient.setQueryData([key, 'a', 'id'], {})

  try {
    resumeChanges.publish('a', 'deleted')

    await vi.waitFor(() => {
      for (const key of keys)
        expect(
          workspaceQueryClient.getQueryState([key, 'a', 'id'])?.isInvalidated,
        ).toBe(true)
    })
  } finally {
    stop()
    workspaceQueryClient.clear()
  }
})
