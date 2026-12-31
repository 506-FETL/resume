import {
  useUserStore,
  type SupabaseUser,
} from '@/modules/identity/store/account'
import { expect, it, vi } from 'vitest'
import {
  changed,
  db,
  notify,
  result,
  resolveRequest,
} from '../../../../../lib/transport/supabase/__SPEC__/query-client'
import { getResumeLibraryPage } from '../catalog/library'
import { DEFAULT_RESUME_APPEARANCE } from '@/modules/resume/contracts/schema/config/appearance'
import type { PersistedResumeSnapshot } from '@/modules/resume/contracts/schema/persisted'
import * as form from '../form'
import { persistPreparedResume } from '@/modules/resume/creation/template/browser-persistence'
import { readCloudResume } from '../get-by-id'
import { deleteOwnedResumes } from '../deletion'

vi.mock('@/modules/identity/store', () => ({
  default: {
    subscribe: vi.fn(),
    getState: () => ({ currentUser: { id: 'owner' } }),
  },
}))

const id = crypto.randomUUID()

const templateBinding = {
  source: 'official' as const,
  templateId: 'classic',
  templateVersion: 2,
}

const loadDefaults = async () => ({
  binding: templateBinding,
  appearance: {
    ...DEFAULT_RESUME_APPEARANCE,
    font: { ...DEFAULT_RESUME_APPEARANCE.font, size: 16 },
  },
})

const snapshot = {
  type: 'default',
  ...DEFAULT_RESUME_APPEARANCE,
  templateBinding,
  self_evaluation: { content: '原文' },
} as PersistedResumeSnapshot

const owner = 'owner'
const options = { resumeId: id, expectedOwner: owner }

const upload = () =>
  form.uploadOfflineResumeToCloud(
    {
      templateBinding,
      basics: { name: '原文', links: ['a', 'b'] },
      user_id: 'stranger',
      extra: 'skip',
    },
    { display_name: '简历' },
    'default',
    options,
  )

it('本地同步只上传白名单字段，正文不能改写用户和目标编号', async () => {
  result({ resume_id: id })
  expect(await upload()).toEqual({ resume_id: id })

  const payload = db.insert.mock.calls[0][0]

  expect(payload).toMatchObject({
    user_id: owner,
    template_binding: templateBinding,
    resume_id: id,
  })

  expect(payload).not.toHaveProperty('extra')
  expect(payload).not.toHaveProperty('templateBinding')
  expect(notify).toHaveBeenCalledTimes(1)
})

it('切换账户不能继续同步，分析上传只回读正文和标签', async () => {
  useUserStore.getState().setCurrentUser({ id: 'other' } as SupabaseUser)
  await expect(upload()).rejects.toThrow('登录状态已改变')
  expect(db.insert).not.toHaveBeenCalled()
  useUserStore.getState().setCurrentUser({ id: owner } as SupabaseUser)
  result({ resume_id: id })

  await form.uploadOfflineResumeToCloud(
    {},
    { display_name: '简历' },
    'default',
    { forAnalysis: true, ...options },
  )

  expect(db.select).toHaveBeenLastCalledWith(
    expect.stringContaining('display_name,updated_at,basics'),
  )
})

it('分析上传超时按本次编号取回已写入的简历，不重复建稿', async () => {
  resolveRequest.mockReturnValueOnce({
    error: { message: '超时' },
    status: 504,
  })

  const saved = {
    resume_id: id,
    display_name: '简历',
    updated_at: 'v1',
    basics: { name: '原文' },
  }

  result(saved)

  await expect(
    form.uploadOfflineResumeToCloud(
      { basics: saved.basics },
      { display_name: saved.display_name },
      'default',
      { forAnalysis: true, ...options },
    ),
  ).resolves.toEqual(saved)

  expect(db.insert).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ resume_id: id }),
  )

  expect(db.eq.mock.calls).toEqual([
    ['user_id', owner],
    ['resume_id', id],
  ])

  expect(db.select.mock.calls[1]).toEqual([
    expect.stringContaining('display_name,updated_at,basics'),
  ])
})

const prepared = {
  operationId: id,
  resumeId: id,
  ownerId: owner,
  mode: 'cloud' as const,
  displayName: '名称',
  description: '描述',
  snapshot,
}

it('未登录不写入，创建和读取不再重复获取会话', async () => {
  useUserStore.getState().setCurrentUser(null)
  await expect(persistPreparedResume(prepared)).rejects.toThrow()
  expect(db.auth.getSession).not.toHaveBeenCalled()
  expect(db.from).not.toHaveBeenCalled()
})

it.each([0, 504, 409])(
  '助手创建遇到断网、网关超时或操作号重复时按原编号核实，明确拒绝不回查 %s',
  async (status) => {
    const create = () =>
      form.createNewResume(loadDefaults, {}, 'default', { operationId: id })

    resolveRequest.mockReturnValueOnce({
      error: { code: status === 409 ? '23505' : '', message: '创建未确认' },
      status,
    })

    result({ resume_id: id })
    expect(await create()).toEqual({ resume_id: id })
    expect(db.insert).toHaveBeenCalledOnce()

    expect(db.eq.mock.calls).toEqual([
      ['user_id', owner],
      ['resume_id', id],
    ])

    resolveRequest.mockReturnValueOnce({
      error: { message: '无权限' },
      status: 403,
    })

    await expect(create()).rejects.toMatchObject({ message: '无权限' })
    expect(db.maybeSingle).toHaveBeenCalledOnce()

    result({ resume_id: crypto.randomUUID() })
    await expect(create()).rejects.toThrow('编号')
    expect(changed).toHaveBeenCalledOnce()
  },
)

it('创建只取回摘要，严格限定发起账户与操作编号', async () => {
  await expect(
    persistPreparedResume({ ...prepared, ownerId: 'other' }),
  ).rejects.toThrow('登录状态已改变')

  await expect(
    persistPreparedResume({ ...prepared, operationId: 'other' }),
  ).rejects.toThrow('操作无效')

  expect(db.insert).not.toHaveBeenCalled()

  result({ resume_id: crypto.randomUUID() })
  await expect(persistPreparedResume(prepared)).rejects.toThrow('编号')
  expect(changed).not.toHaveBeenCalled()

  result({
    resume_id: id,
    display_name: '名称',
    created_at: '2026-02-01',
    updated_at: '2026-02-01',
  })

  await expect(persistPreparedResume(prepared)).resolves.toMatchObject({
    resumeId: id,
  })

  expect(db.maybeSingle).not.toHaveBeenCalled()

  expect(db.select).toHaveBeenLastCalledWith(
    'resume_id,display_name,description,created_at,updated_at',
  )

  expect(changed).toHaveBeenCalledExactlyOnceWith(id)
  expect(notify).toHaveBeenCalledExactlyOnceWith(owner, 'created')
})

it('模板创建明确失败不反查，不发布创建成功或刷新通知', async () => {
  resolveRequest.mockReturnValueOnce({
    status: 400,
    error: { code: '22001', message: '名称过长' },
  })

  await expect(persistPreparedResume(prepared)).rejects.toMatchObject({
    code: '22001',
  })

  resolveRequest.mockReturnValueOnce({ status: 403, error: { code: '42501' } })
  await expect(persistPreparedResume(prepared)).rejects.toThrow('没有权限')
  expect(db.maybeSingle).not.toHaveBeenCalled()
  expect(changed).not.toHaveBeenCalled()
  expect(notify).not.toHaveBeenCalled()
})

it.each([504, 409])(
  '模板创建遇到 %s 只核对原账户和编号，取回已保存摘要后通知一次',
  async (status) => {
    resolveRequest.mockReturnValueOnce({
      status,
      error: { code: status === 409 ? '23505' : '' },
    })

    result({ resume_id: id, created_at: '2026-01-01', display_name: '已保存' })

    await expect(persistPreparedResume(prepared)).resolves.toMatchObject({
      displayName: '已保存',
      resumeId: id,
      createdAt: '2026-01-01',
    })

    expect(db.insert).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        user_id: owner,
        resume_id: id,
        template_binding: templateBinding,
      }),
    )

    expect(db.eq.mock.calls).toEqual([
      ['user_id', owner],
      ['resume_id', id],
    ])

    expect(db.maybeSingle).toHaveBeenCalledOnce()
    expect(notify).toHaveBeenCalledExactlyOnceWith(owner, 'created')
    expect(changed).toHaveBeenCalledExactlyOnceWith(id)
  },
)

it('模板创建回执丢失，核对失败或查无记录时不报告成功', async () => {
  for (const error of [null, { message: '查询失败' }]) {
    resolveRequest.mockReturnValueOnce({
      status: 0,
      error: { message: '创建未确认' },
    })

    result(null, error)

    await expect(persistPreparedResume(prepared)).rejects.toMatchObject({
      message: '创建未确认',
    })
  }

  expect(db.maybeSingle).toHaveBeenCalledTimes(2)
  expect(changed).not.toHaveBeenCalled()
  expect(notify).not.toHaveBeenCalled()
})

it('云端简历读取只取一次且不改写修订，列表保留已有的模板版本', async () => {
  result({ resume_id: id, template_binding: null, updated_at: 'r1' })
  expect(await readCloudResume(id)).toMatchObject({ updated_at: 'r1' })
  expect(db.select).toHaveBeenCalledOnce()
  expect(db.update).not.toHaveBeenCalled()

  result([
    {
      resume_id: id,
      template_binding: templateBinding,
      derived_status: 'failed',
    },
  ])

  expect(await getResumeLibraryPage('owner', 'all', 0)).toMatchObject([
    { templateBinding, derived_status: 'failed' },
  ])
})

it('新简历使用模板外观，返回缺少编号 不能宣告成功，批量删除仅报告实际删除项', async () => {
  await expect(
    form.createNewResume(loadDefaults, {}, 'default', {
      expectedOwner: 'other',
    }),
  ).rejects.toThrow('账号已改变')

  result({})
  await expect(form.createNewResume(loadDefaults)).rejects.toThrow('编号')
  expect(changed).not.toHaveBeenCalled()
  result({ resume_id: id })
  expect(await form.createNewResume(loadDefaults)).toEqual({ resume_id: id })

  expect(db.insert).toHaveBeenCalledWith(
    expect.objectContaining({
      font: expect.objectContaining({ size: 16 }),
      user_id: owner,
    }),
  )

  changed.mockClear()

  const other = crypto.randomUUID()

  await expect(deleteOwnedResumes([id, 'bad'])).rejects.toMatchObject({
    code: 'RESUME_NOT_FOUND',
  })

  result([id])
  expect(await deleteOwnedResumes([id, other])).toEqual([id])
  expect(changed.mock.calls).toEqual([[id]])

  expect(db.rpc).toHaveBeenLastCalledWith('delete_confirmed_resumes', {
    p_resume_ids: [id, other],
  })

  result(null)
  await expect(deleteOwnedResumes([id])).rejects.toThrow('无法确认')
  result([other])
  await expect(deleteOwnedResumes([id])).rejects.toThrow('无法确认')
  expect(changed).toHaveBeenCalledOnce()
})
