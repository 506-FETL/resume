// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { getDashboardCloudResumes } from '@/modules/workspace/adapters/insights-service'
import {
  db,
  resolveRequest,
} from '@/lib/transport/supabase/__SPEC__/query-client'

afterEach(() => {
  vi.restoreAllMocks()
})

it.each([true, false])(
  '只为桌面预览取模板绑定，按本人和稳定顺序取两条。桌面 %s',
  async (desktop) => {
    const media = window.matchMedia('(min-width: 768px)')

    const match = vi
      .spyOn(window, 'matchMedia')
      .mockReturnValue({ ...media, matches: desktop })

    resolveRequest.mockReturnValueOnce({ data: [], count: 4, error: null })

    await expect(getDashboardCloudResumes('owner')).resolves.toEqual({
      items: [],
      total: 4,
    })

    expect(match).toHaveBeenCalledWith('(min-width: 768px)')
    expect(db.from).toHaveBeenCalledWith('dashboard_resume_cards')

    expect(db.select).toHaveBeenCalledWith(
      'resume_id,created_at,updated_at,type,display_name,parent_resume_id' +
        (desktop ? ',template_binding' : ''),
      { count: 'exact' },
    )

    expect(db.eq.mock.calls).toEqual([['user_id', 'owner']])

    expect(db.order.mock.calls).toEqual([
      ['updated_at', { ascending: false }],
      ['created_at', { ascending: false }],
      ['id', { ascending: false }],
    ])

    expect(db.limit).toHaveBeenCalledWith(2)
  },
)

it('云端卡片区分权限撤销、临时失败和缺失总数', async () => {
  resolveRequest
    .mockReturnValueOnce({ error: { code: '42501' } })
    .mockReturnValueOnce({ error: { message: '超时' }, status: 503 })
    .mockReturnValueOnce({ data: [], count: null, error: null })

  await expect(getDashboardCloudResumes('owner')).rejects.toMatchObject({
    reason: 'denied',
  })

  await expect(getDashboardCloudResumes('owner')).rejects.toMatchObject({
    reason: 'failed',
  })

  await expect(getDashboardCloudResumes('owner')).rejects.toThrow(
    '云端简历数量',
  )
})
