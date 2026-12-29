import quick, { getQuickResumeId } from '../quick-dialog'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import { cardsKey, getCurrentPage } from '../data/management'
import { getDialogRows } from '../data/readers'
import { expect, it, vi } from 'vitest'
import { deferred } from '../../../../../tests/support/vitest/deferred'
import { bindReleaseCreation } from '@/modules/share/application/create-release'
import {
  created,
  frozen,
  creationPorts,
  currentInput,
  historyInput,
} from '@/modules/share/application/__SPEC__/fixtures'
import {
  ShareInsertRejected,
  SharePasswordRequired,
} from '@/modules/share/contracts/publication'
import type { CreateShareOptions } from '@/modules/share/contracts/share.types'
import { createShareStore } from '../state'

const password = '本地测试'
const settings = { purpose: 'application' as const }

function fixture() {
  quick.getState().closeDialog()
  client.clear()

  const ports = creationPorts()
  const invalidateVersionPages = vi.fn()
  const createResumeShareRelease = bindReleaseCreation(ports)

  const owner = {
    setResumeShareActive: vi.fn(),
    updateResumeShareSettings: vi.fn(),
    archiveResumeShare: vi.fn(),
    deleteResumeShare: vi.fn(),
  }

  const listResumeShares = vi.fn(async () => [created])

  const store = createShareStore({
    currentOwner: () => 'owner',
    invalidateVersionPages,
    listResumeShares,
    readShareManagementPage: vi.fn(),
    readShareManagementCounts: vi.fn(),
    loadCreation: async () => ({ createResumeShareRelease }),
    loadOwnerActions: async () => owner,
    loadPublication: vi.fn(),
  })

  const state = () => {
    const ui = store.useShareStore.getState()

    return {
      ...ui,
      shares: getDialogRows('owner', getQuickResumeId()),
      pageShares: getCurrentPage('owner', ui)?.shares ?? [],
    }
  }

  const submit = (options: CreateShareOptions = {}) =>
    state().createRelease('resume', currentInput, {
      ...settings,
      ...options,
    })

  const retry = () => state().createRelease('resume', historyInput, settings)

  const switchAccounts = () => {
    store.resetAccount()
    store.resetAccount()
  }

  return {
    store,
    listResumeShares,
    owner,
    state,
    ports,
    submit,
    retry,
    switchAccounts,
    invalidateVersionPages,
  }
}

it('冻结时阻止双击，切换 A→B→A 后旧回执不会继续创建或更新版本候选', async () => {
  const { ports, submit, switchAccounts, invalidateVersionPages } = fixture()
  const started = deferred<void>()
  const result = deferred<void>()

  ports.freeze.mockImplementationOnce(async (_, versionName) => {
    started.resolve()
    await result.promise

    return { ...frozen, freeze: { versionName, snapshot: frozen.snapshot } }
  })

  const pending = submit({ password })

  await started.promise
  await expect(submit()).rejects.toThrow('创建中')
  switchAccounts()
  result.resolve()
  await expect(pending).rejects.toThrow('登录状态')
  expect(ports.insert).not.toHaveBeenCalled()
  expect(invalidateVersionPages).not.toHaveBeenCalled()

  await submit()
  expect(ports.freeze).toHaveBeenCalledTimes(2)
  expect(ports.insert).toHaveBeenCalledOnce()
})

it('切换账户后不能确认旧请求的结果', async () => {
  const { ports, submit, switchAccounts } = fixture()

  ports.insert.mockImplementationOnce(async () => {
    switchAccounts()

    return { ...created, has_password: true }
  })

  await expect(submit({ password })).rejects.toThrow('登录状态')
})

it('投递超时后重试沿用操作号，找回已有链接后下一次使用新操作号', async () => {
  const { ports, submit, invalidateVersionPages } = fixture()

  ports.insert.mockRejectedValueOnce(new Error('超时'))
  await expect(submit({ password })).rejects.toThrow('尚未确认创建结果')
  expect(invalidateVersionPages).not.toHaveBeenCalled()

  ports.insert.mockResolvedValueOnce({
    ...created,
    has_password: true,
    token: '上次地址',
    replayed: true,
  })

  await expect(submit()).resolves.toBe('replayed')
  expect(invalidateVersionPages).toHaveBeenCalledOnce()
  await expect(submit()).resolves.toBe('created')

  const [first, retry, next] = ports.insert.mock.calls.map(
    ([, , policy]) => policy.operationId,
  )

  expect(first).toBe(retry)
  expect(next).not.toBe(first)
})

it('历史版本、正式投递和不同账号之间不共用未确认的操作号', async () => {
  const { ports, submit, retry, switchAccounts } = fixture()

  ports.insert.mockRejectedValueOnce(new Error('中断'))
  await expect(submit()).rejects.toThrow('尚未确认创建结果')
  await retry()
  switchAccounts()
  await submit()

  expect(
    new Set(ports.insert.mock.calls.map(([, , policy]) => policy.operationId))
      .size,
  ).toBe(3)
})

it('发布明确回滚、模板转换失败都不保留冻结命令或刷新候选', async () => {
  const { ports, submit, invalidateVersionPages } = fixture()

  ports.freeze.mockRejectedValueOnce(Error('模板错误'))
  await expect(submit()).rejects.toThrow('模板错误')
  expect(ports.insert).not.toHaveBeenCalled()
  ports.insert.mockRejectedValueOnce(new ShareInsertRejected('命令无效'))
  await expect(submit()).rejects.toThrow('命令无效')
  expect(invalidateVersionPages).not.toHaveBeenCalled()
  await submit()
  expect(invalidateVersionPages).toHaveBeenCalledOnce()
})

it('旧客户端未完成的设密链接不能移除密码，更新修订后可手动启用', async () => {
  const { owner, state } = fixture()
  const waiting = { ...created, is_active: false }

  client.setQueryData(cardsKey('owner', state()), {
    shares: [waiting],
    groups: {},
    total: 1,
  })

  const settings = { label: null, expiresAt: null, allowComments: false }

  await expect(
    state().updateSettings(waiting, { ...settings, password: null }),
  ).rejects.toThrow('访问密码')

  expect(owner.updateResumeShareSettings).not.toHaveBeenCalled()
  owner.setResumeShareActive.mockRejectedValueOnce(new SharePasswordRequired())
  await expect(state().setActive(waiting, true)).rejects.toThrow('访问密码')

  const update = () =>
    state().updateSettings(waiting, { ...settings, password })

  owner.updateResumeShareSettings.mockRejectedValueOnce(Error('核实失败'))
  await expect(update()).rejects.toThrow('核实失败')
  expect(state().pageShares).toEqual([waiting])

  const secured = { ...waiting, has_password: true, settings_revision: 2 }

  owner.updateResumeShareSettings.mockResolvedValueOnce(secured)
  await update()

  expect(owner.updateResumeShareSettings).toHaveBeenLastCalledWith(
    created.id,
    { expectedRevision: 1, changes: { password } },
    expect.any(Function),
  )

  owner.setResumeShareActive.mockResolvedValueOnce({
    is_active: true,
    has_password: true,
    settings_revision: 3,
  })

  await state().setActive(state().pageShares[0], true)

  expect(owner.setResumeShareActive).toHaveBeenLastCalledWith(
    created.id,
    true,
    2,
  )

  expect(state().pageShares[0]).toMatchObject({
    is_active: true,
    has_password: true,
    settings_revision: 3,
  })
})
