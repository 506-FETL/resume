// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { deferred } from '../../../../tests/support/vitest/deferred'
import { share, fixed } from '@/flows/share/__SPEC__/fixtures'
import type { CreationContext } from '@/modules/share/application/create-release'
import { frozen } from '@/modules/share/application/__SPEC__/fixtures'
import type { ResolvedResumeShareRelease } from '@/modules/share/contracts/share.types'
import user, { type SupabaseUser } from '@/store/user'
import store from '@/flows/share/store'

const api = vi.hoisted(() => ({
  listResumeShares: vi.fn(),
  archiveResumeShare: vi.fn(),
  deleteResumeShare: vi.fn(),
  setResumeShareActive: vi.fn(),
  updateResumeShareSettings: vi.fn(),
  createResumeShareRelease: vi.fn(),
  publishResumeShareRelease: vi.fn(),
  invalidateVersionPages: vi.fn(),
  clearOptionPages: vi.fn(),
}))

vi.mock('@/modules/share/adapters/supabase/records', () => api)
vi.mock('@/modules/share/adapters/supabase/owner-actions', () => api)
vi.mock('@/flows/share/publication/create', () => api)
vi.mock('@/modules/share/adapters/supabase/release-publication', () => api)
vi.mock('@/flows/resume/options/pages', () => api)

const { id, resume_id: resumeId } = share

const login = (id: string) =>
  user.getState().setCurrentUser({ id } as SupabaseUser)

const state = store.getState
const invalidate = vi.fn()
const reload = vi.fn()

const settings = {
  label: '候选',
  expiresAt: null,
  password: undefined,
  allowComments: false,
  showEmail: false,
}

beforeEach(() => {
  vi.resetAllMocks()
  login('owner')

  store.setState({
    shares: [share],
    pageShares: [share],
    managementOpen: true,
    openForResumeId: resumeId,
    invalidateManagement: invalidate,
    reloadPage: reload,
  })
})

afterEach(() => {
  user.getState().setCurrentUser(null)
  store.setState(store.getInitialState(), true)
})

test('弹窗复用同一简历的读取，关闭后忽略响应，重试成功清除错误', async () => {
  api.listResumeShares
    .mockResolvedValueOnce([share])
    .mockRejectedValueOnce(Error('加载中断'))
    .mockResolvedValueOnce([share])

  state().openDialog(resumeId, '简历')

  const pending = state().loadDialogShares(resumeId)

  state().closeDialog()
  await pending
  expect(api.listResumeShares).toHaveBeenCalledOnce()
  expect(state().shares).toEqual([])
  state().openDialog(resumeId, '简历')
  await vi.waitFor(() => expect(state().dialogError).toBe('加载中断'))
  await state().loadDialogShares(resumeId)

  expect(state()).toMatchObject({
    dialogLoading: false,
    dialogError: null,
    shares: [share],
  })
})

test('同一分享一次只允许一个写操作，服务端状态同步到列表和弹窗', async () => {
  api.setResumeShareActive.mockResolvedValue({
    is_active: false,
    updated_at: 'next',
  })

  const save = state().setActive(id, false)

  expect(state().pendingShareIds).toEqual([id])
  await expect(state().updateSettings(id, settings)).rejects.toThrow(/进行中/)
  await save

  for (const rows of [state().pageShares, state().shares])
    expect(rows[0]).toMatchObject({ is_active: false, updated_at: 'next' })
  expect(state().pendingShareIds).toEqual([])
})

test('密码未变沿用旧状态，显式清空时撤销密码，设置失败后可以重试', async () => {
  api.updateResumeShareSettings.mockRejectedValueOnce(Error('保存失败'))
  await expect(state().updateSettings(id, settings)).rejects.toThrow('保存失败')
  expect(state().shares[0]).toEqual(share)
  await state().updateSettings(id, { ...settings, password: 'example' })
  await state().updateSettings(id, settings)

  expect(state().shares[0]).toMatchObject({
    has_password: true,
    allowComments: false,
    showEmail: false,
    label: '候选',
  })

  await state().updateSettings(id, { ...settings, password: null })
  expect(state().pageShares[0].has_password).toBe(false)
})

test('投递新版本使历史缓存失效，后续发布采用实际返回记录', async () => {
  api.createResumeShareRelease.mockImplementationOnce(
    async (_id, _release, _options, context: CreationContext) => {
      context.invalidateVersions()

      return { ...share, id: 'new' }
    },
  )

  await state().createRelease(resumeId, 'saved-current', {
    purpose: 'application',
  })

  expect(api.invalidateVersionPages).toHaveBeenCalledWith(resumeId)
  expect(state().pageShares.map((row) => row.id)).toEqual(['new', id])

  api.publishResumeShareRelease.mockResolvedValue({
    ...share,
    currentReleaseId: 'replacement',
  })

  await state().publishRelease(id, {
    source: fixed,
  } as ResolvedResumeShareRelease)

  expect(state().shares[1].currentReleaseId).toBe('replacement')
  expect(state().pageShares[1]).toEqual(state().shares[1])
})

test('归档停用链接，删除同步移除并关闭关联弹窗', async () => {
  state().openArchiveDialog(id)
  await state().archive(id)
  expect(state().archiveDialogOpen).toBe(false)

  expect(state().shares[0]).toMatchObject({
    archivedAt: expect.any(String),
    is_active: false,
  })

  state().openSettingsDialog(id)
  state().openDeleteDialog(id)
  state().openVersionDialog(id)
  await state().remove(id)

  expect(state()).toMatchObject({
    pageShares: [],
    shares: [],
    settingsDialogOpen: false,
    deleteDialogOpen: false,
    versionDialogOpen: false,
    pendingShareIds: [],
  })

  expect(invalidate).toHaveBeenCalledTimes(2)
})

test('筛选与重置回第一页，切换账号终止旧写入并清掉弹窗', async () => {
  store.setState({ pageNumber: 4 })

  state().setResumeFilters([resumeId], {
    resume_id: resumeId,
    display_name: '投递版',
  })

  expect(state().resumeFilterNames[resumeId]).toBe('投递版')
  state().setSearchKeyword('测试')
  state().resetFilters()

  expect(state()).toMatchObject({
    pageNumber: 1,
    resumeFilters: [],
    searchKeyword: '',
  })

  expect(reload).toHaveBeenCalledTimes(2)
  state().openSettingsDialog(id)

  api.setResumeShareActive.mockImplementation(async () => {
    login('next')

    return { is_active: false }
  })

  await expect(state().setActive(id, false)).rejects.toThrow(/登录状态/)

  expect(state()).toMatchObject({
    settingsDialogOpen: false,
    shares: [],
    pageShares: [],
    pendingShareIds: [],
  })
})

test('先创建后读回旧空列表，新链接保留，令牌刷新不影响同一账户请求', async () => {
  const list = deferred<(typeof share)[]>()
  const next = { ...share, id: 'new' }

  api.listResumeShares.mockReturnValueOnce(list.promise)
  api.createResumeShareRelease.mockResolvedValueOnce(next)
  state().openDialog(resumeId, '开发简历')

  const pending = state().loadDialogShares(resumeId)
  const submit = state().createRelease(resumeId, frozen)

  login('owner')
  await submit
  expect(state().shares).toEqual([next])

  list.resolve([])
  await pending
  expect(state().shares).toEqual([next])
  expect(state().dialogLoading).toBe(false)
})

test('较早查询保留其他链接，修改不回退，删除不复活，创建不重复', async () => {
  const list = deferred<(typeof share)[]>()
  const old = { ...share, id: 'existing' }
  const next = { ...share, id: 'new' }

  api.listResumeShares.mockReturnValueOnce(list.promise)
  api.createResumeShareRelease.mockResolvedValueOnce(next)
  state().openDialog(resumeId, '开发简历')

  const pending = state().loadDialogShares(resumeId)

  await state().createRelease(resumeId, frozen)
  await state().updateSettings(next.id, settings)
  await state().remove(share.id)

  list.resolve([next, old, share])
  await pending

  expect(state().shares).toEqual([
    expect.objectContaining({ id: next.id, label: settings.label }),
    old,
  ])
})

test('旧列表失败时保留新链接与重试提示', async () => {
  const list = deferred<(typeof share)[]>()
  const next = { ...share, id: 'new' }

  api.listResumeShares.mockReturnValueOnce(list.promise)
  api.createResumeShareRelease.mockResolvedValueOnce(next)
  state().openDialog(resumeId, '开发简历')

  const pending = state().loadDialogShares(resumeId)

  await state().createRelease(resumeId, frozen)
  list.reject(Error('暂时无法读取'))
  await pending
  expect(state().shares).toEqual([next])
  expect(state().dialogError).toBe('暂时无法读取')
})
