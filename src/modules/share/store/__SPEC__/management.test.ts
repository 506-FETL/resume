import { workspaceQueryClient as client } from '@/lib/data/query-client'
import quick, { getQuickResumeId } from '../quick-dialog'
import { cardsKey, getCurrentPage } from '../data/management'
import { dialogKey, getDialogRows } from '../data/readers'
// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { deferred } from '../../../../../tests/support/vitest/deferred'
import { share } from '@/modules/share/flows/__SPEC__/fixtures'
import type { CreationContext } from '@/modules/share/application/create-release'
import {
  frozen,
  currentInput,
  historyInput,
} from '@/modules/share/application/__SPEC__/fixtures'
import {
  ShareChangeUnconfirmed,
  ShareSettingsConflict,
} from '@/modules/share/contracts/publication'
import user, { type SupabaseUser } from '@/modules/identity/store'
import store from '@/modules/share/store'

const api = vi.hoisted(() => ({
  listResumeShares: vi.fn(),
  getResumeShareRecord: vi.fn(),
  readShareManagementPage: vi.fn(),
  readShareManagementCounts: vi.fn(),
  archiveResumeShare: vi.fn(),
  deleteResumeShare: vi.fn(),
  setResumeShareActive: vi.fn(),
  updateResumeShareSettings: vi.fn(),
  createResumeShareRelease: vi.fn(),
  publishResumeShareRelease: vi.fn(),
  invalidateVersionPages: vi.fn(),
}))

vi.mock('@/modules/share/adapters/supabase/management', () => api)
vi.mock('@/modules/share/adapters/supabase/records', () => api)
vi.mock('@/modules/share/adapters/supabase/create-release', () => api)
vi.mock('@/modules/share/adapters/supabase/owner-actions', () => api)
vi.mock('@/modules/share/adapters/supabase/release-publication', () => api)
vi.mock('@/modules/share/flows/publication/create', () => api)
vi.mock('@/modules/resume/flows/options/pages', () => api)

const { id, resume_id: resumeId } = share

const login = (id: string) =>
  user.getState().setCurrentUser({ id } as SupabaseUser)

const state = () => {
  const ui = { ...store.getState(), ...quick.getState() }
  const owner = user.getState().currentUser?.id
  const dialog = client.getQueryState(dialogKey(owner, getQuickResumeId()))

  return {
    ...ui,
    shares: getDialogRows(owner, getQuickResumeId()),
    pageShares: getCurrentPage(owner, ui)?.shares ?? [],
    dialogError: dialog?.error?.message ?? null,
    dialogLoading: dialog?.fetchStatus === 'fetching',
  }
}

const invalidate = vi.fn()

const settings = {
  label: '候选',
  expiresAt: null,
  password: undefined,
  allowComments: false,
  showEmail: false,
}

beforeEach(async () => {
  vi.resetAllMocks()
  login('owner')

  client.setQueryData(cardsKey('owner', state()), {
    shares: [share],
    groups: {},
    total: 1,
  })

  api.listResumeShares.mockResolvedValueOnce([share])
  quick.getState().openDialog(resumeId, null)
  await store.getState().loadDialogShares(resumeId)
  api.listResumeShares.mockClear()
  api.invalidateVersionPages.mockClear()

  store.setState({
    managementOpen: true,
    invalidateManagement: invalidate,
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
    settings_revision: 2,
    updated_at: 'next',
  })

  const save = state().setActive(share, false)

  expect(state().pendingShareIds).toEqual([id])

  await expect(state().updateSettings(share, settings)).rejects.toThrow(
    /进行中/,
  )

  await save

  expect(api.setResumeShareActive).toHaveBeenCalledExactlyOnceWith(
    id,
    false,
    share.settings_revision,
  )

  for (const rows of [state().pageShares, state().shares])
    expect(rows[0]).toMatchObject({ is_active: false, updated_at: 'next' })
  expect(state().pendingShareIds).toEqual([])
})

test('密码未变沿用旧状态，显式清空时撤销密码，设置失败后可以重试', async () => {
  api.updateResumeShareSettings.mockRejectedValueOnce(Error('保存失败'))

  await expect(state().updateSettings(share, settings)).rejects.toThrow(
    '保存失败',
  )

  expect(state().shares[0]).toEqual(share)

  const secured = {
    ...share,
    settings_revision: 2,
    has_password: true,
    allowComments: false,
    showEmail: false,
    label: settings.label,
  }

  api.updateResumeShareSettings.mockResolvedValueOnce(secured)
  await state().updateSettings(share, { ...settings, password: 'example' })

  expect(api.updateResumeShareSettings).toHaveBeenLastCalledWith(
    id,
    {
      expectedRevision: 1,
      changes: {
        label: settings.label,
        allowComments: false,
        showEmail: false,
        password: 'example',
      },
    },
    expect.any(Function),
  )

  await state().updateSettings(state().shares[0], settings)
  expect(api.updateResumeShareSettings).toHaveBeenCalledTimes(2)
  expect(api.getResumeShareRecord).not.toHaveBeenCalled()

  expect(state().shares[0]).toMatchObject({
    has_password: true,
    allowComments: false,
    showEmail: false,
    label: '候选',
  })

  api.updateResumeShareSettings.mockResolvedValueOnce({
    ...secured,
    settings_revision: 3,
    has_password: false,
  })

  await state().updateSettings(state().shares[0], {
    ...settings,
    password: null,
  })

  expect(api.updateResumeShareSettings).toHaveBeenLastCalledWith(
    id,
    { expectedRevision: 2, changes: { password: null } },
    expect.any(Function),
  )

  expect(state().pageShares[0].has_password).toBe(false)
})

test('投递新版本使历史缓存失效，后续发布采用实际返回记录', async () => {
  api.createResumeShareRelease.mockImplementationOnce(
    async (_id, _release, _options, context: CreationContext) => {
      context.invalidateVersions()

      return { ...share, id: 'new' }
    },
  )

  await state().createRelease(resumeId, currentInput, {
    purpose: 'application',
  })

  expect(api.invalidateVersionPages).toHaveBeenCalledWith(resumeId)
  expect(state().pageShares.map((row) => row.id)).toEqual(['new', id])

  api.publishResumeShareRelease.mockResolvedValue({
    ...share,
    currentReleaseId: 'replacement',
  })

  await state().publishRelease(share, frozen)

  expect(api.publishResumeShareRelease).toHaveBeenCalledExactlyOnceWith(
    share,
    frozen,
    expect.objectContaining({ ownerId: 'owner' }),
  )

  expect(state().shares[1].currentReleaseId).toBe('replacement')
  expect(state().pageShares[1]).toEqual(state().shares[1])
})

test.each([
  ['设置冲突', new ShareSettingsConflict()],
  ['结果未确认', new ShareChangeUnconfirmed()],
] as const)(
  '换版遇到%s时重新读取来源，保留原卡片直到管理页刷新',
  async (_, failure) => {
    const newer = { ...share, settings_revision: 3, currentReleaseId: 'other' }

    api.publishResumeShareRelease.mockRejectedValueOnce(failure)
    api.listResumeShares.mockResolvedValueOnce([newer])

    await expect(state().publishRelease(share, frozen)).rejects.toBe(failure)
    await vi.waitFor(() => expect(state().shares).toEqual([newer]))
    expect(invalidate).toHaveBeenCalledOnce()
    expect(state().pageShares).toEqual([share])
    expect(state().pendingShareIds).toEqual([])
    expect(api.publishResumeShareRelease).toHaveBeenCalledOnce()
  },
)

test('换版期间拒绝重复提交，列表切走后迟到回执不能重新插入旧卡片', async () => {
  const pending = deferred<typeof share>()

  api.publishResumeShareRelease.mockReturnValueOnce(pending.promise)

  const first = state().publishRelease(share, frozen)

  await expect(state().publishRelease(share, frozen)).rejects.toThrow(
    '操作正在进行中',
  )

  await expect(
    state().publishRelease(share, { ...frozen, displayName: '其他内容' }),
  ).rejects.toThrow('操作正在进行中')

  expect(state().pendingShareIds).toEqual([id])
  client.clear()
  quick.getState().closeDialog()
  pending.resolve({ ...share, currentReleaseId: 'later' })
  await first
  expect(api.publishResumeShareRelease).toHaveBeenCalledOnce()
  expect(invalidate).toHaveBeenCalledOnce()

  expect(state()).toMatchObject({
    shares: [],
    pageShares: [],
    pendingShareIds: [],
  })
})

test('换版时切换账号，不为新账号回读旧链接或显示旧错误', async () => {
  api.publishResumeShareRelease.mockImplementationOnce(async () => {
    login('other')

    throw new ShareSettingsConflict()
  })

  await expect(state().publishRelease(share, frozen)).rejects.toThrow(
    /登录状态/,
  )

  expect(api.listResumeShares).not.toHaveBeenCalled()

  expect(state()).toMatchObject({
    shares: [],
    pageShares: [],
    pendingShareIds: [],
  })
})

test('归档停用链接，删除同步移除并关闭关联弹窗', async () => {
  const archived = {
    ...share,
    settings_revision: 2,
    is_active: false,
    archivedAt: '2026-10-02T00:00:00Z',
  }

  api.archiveResumeShare.mockResolvedValueOnce(archived)
  state().openArchiveDialog(id)
  await state().archive(share)

  expect(api.archiveResumeShare).toHaveBeenCalledExactlyOnceWith(
    id,
    share.settings_revision,
  )

  expect(state().archiveDialogOpen).toBe(false)

  expect(state().shares[0]).toMatchObject({
    archivedAt: expect.any(String),
    is_active: false,
  })

  state().openSettingsDialog(id)
  state().openDeleteDialog(id)
  state().openVersionDialog(id)
  await state().remove(state().shares[0])

  expect(api.deleteResumeShare).toHaveBeenCalledExactlyOnceWith(
    id,
    archived.settings_revision,
  )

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

  expect(state().pageKeyword).toBe('')
  state().openSettingsDialog(id)

  api.setResumeShareActive.mockImplementation(async () => {
    login('next')

    return { is_active: false }
  })

  await expect(state().setActive(share, false)).rejects.toThrow(/登录状态/)

  expect(state()).toMatchObject({
    settingsDialogOpen: false,
    target: null,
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
  state().closeDialog()
  state().openDialog(resumeId, '开发简历')

  const pending = state().loadDialogShares(resumeId)
  const submit = state().createRelease(resumeId, historyInput)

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
  state().closeDialog()
  state().openDialog(resumeId, '开发简历')

  const pending = state().loadDialogShares(resumeId)

  await state().createRelease(resumeId, historyInput)

  api.updateResumeShareSettings.mockResolvedValueOnce({
    ...next,
    settings_revision: 2,
    label: settings.label,
    allowComments: false,
    showEmail: false,
  })

  await state().updateSettings(next, settings)
  await state().remove(share)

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
  state().closeDialog()
  state().openDialog(resumeId, '开发简历')

  const pending = state().loadDialogShares(resumeId)

  await state().createRelease(resumeId, historyInput)
  list.reject(Error('暂时无法读取'))
  await pending
  expect(state().shares).toEqual([next])
  expect(state().dialogError).toBe('暂时无法读取')
})

test('设置结果与命令不符时刷新服务端设置', async () => {
  const newer = { ...share, settings_revision: 3, label: '另一个窗口' }

  api.updateResumeShareSettings.mockResolvedValueOnce(newer)
  api.listResumeShares.mockResolvedValueOnce([newer])

  await expect(state().updateSettings(share, settings)).rejects.toBeInstanceOf(
    ShareChangeUnconfirmed,
  )

  await vi.waitFor(() => expect(state().shares).toEqual([newer]))
  expect(state().pageShares).toEqual([share])
  expect(invalidate).toHaveBeenCalledOnce()
  expect(state().pendingShareIds).toEqual([])
})
