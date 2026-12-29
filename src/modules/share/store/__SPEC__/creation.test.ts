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
  type PublicationCheckpoint,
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

it('冻结时阻止双击，切换 A→B→A 后旧回执不会继续创建、激活或更新版本候选', async () => {
  const { ports, submit, switchAccounts, invalidateVersionPages } = fixture()
  const started = deferred<void>()
  const result = deferred<void>()

  ports.projectFreeze.mockImplementationOnce(async (freeze) => {
    started.resolve()
    await result.promise

    return { ...frozen, freeze }
  })

  const pending = submit({ password })

  await started.promise
  await expect(submit()).rejects.toThrow('创建中')
  switchAccounts()
  result.resolve()
  await expect(pending).rejects.toThrow('登录状态')
  expect(ports.insert).not.toHaveBeenCalled()
  expect(ports.acknowledge).not.toHaveBeenCalled()
  expect(invalidateVersionPages).not.toHaveBeenCalled()

  await submit()
  expect(ports.projectFreeze).toHaveBeenCalledTimes(2)
  expect(ports.insert).toHaveBeenCalledOnce()
})

it('切换账户后不能确认旧请求的结果', async () => {
  const { ports, submit, switchAccounts } = fixture()

  ports.insert.mockImplementationOnce(async () => {
    switchAccounts()

    return { ...created, has_password: true }
  })

  await expect(submit({ password })).rejects.toThrow('登录状态')
  expect(ports.acknowledge).not.toHaveBeenCalled()
})

type Published = Extract<PublicationCheckpoint, { phase: 'published' }>

function published(
  operationId: string,
  updates: Partial<Published> = {},
): Published {
  return {
    operationId,
    phase: 'published',
    shareId: created.id,
    label: created.label,
    createdAt: created.created_at,
    active: true,
    archivedAt: null,
    expiresAt: null,
    passwordPending: false,
    settingsRevision: created.settings_revision,
    ...updates,
  }
}

function checkpoint(operationId: string): PublicationCheckpoint {
  if (frozen.source.kind !== 'history') throw Error('测试版本无效')

  return {
    phase: 'frozen',
    operationId,
    frozen: frozen.source,
    displayName: frozen.displayName,
  }
}

it('密码、冻结和发布一起提交。超时后先核实，不重发或清理已创建链接', async () => {
  const { ports, submit, invalidateVersionPages } = fixture()

  ports.insert.mockRejectedValueOnce(Error('发布超时'))

  await expect(submit({ password })).rejects.toMatchObject({
    phase: 'freeze-unknown',
  })

  expect(ports.inspect).not.toHaveBeenCalled()
  expect(invalidateVersionPages).not.toHaveBeenCalled()

  const { operationId } = ports.insert.mock.calls[0][2]

  ports.inspect.mockResolvedValueOnce(published(operationId))

  await expect(submit({ password: '另一个密码' })).rejects.toMatchObject({
    phase: 'existing',
    operationId,
  })

  expect(ports.insert).toHaveBeenCalledOnce()
  expect(ports.acknowledge).not.toHaveBeenCalled()
})

it('历史选择提交超时后，不能自动消耗已删除的回执', async () => {
  const { ports, retry } = fixture()

  ports.insert.mockRejectedValueOnce(Error('网络中断'))
  await expect(retry()).rejects.toMatchObject({ phase: 'insert-unknown' })

  const { operationId } = ports.insert.mock.calls[0][2]

  ports.inspect.mockResolvedValueOnce({ phase: 'removed', operationId })
  await expect(retry()).rejects.toMatchObject({ phase: 'removed', operationId })
  expect(ports.acknowledge).not.toHaveBeenCalled()
  expect(ports.insert).toHaveBeenCalledOnce()
})

it('旧冻结检查点需要明确选择，沿用原版本，不重复保存', async () => {
  const { ports, submit } = fixture()
  const operationId = crypto.randomUUID()

  ports.inspect.mockResolvedValue(checkpoint(operationId))

  await expect(
    submit({ recovery: { kind: 'recover', operationId: 'other' } }),
  ).rejects.toMatchObject({ phase: 'freeze-unavailable' })

  await submit({ recovery: { kind: 'recover', operationId } })
  expect(ports.recoverFrozen).toHaveBeenCalledOnce()
  expect(ports.prepareFreeze).not.toHaveBeenCalled()

  expect(ports.insert).toHaveBeenCalledWith(
    'resume',
    frozen,
    expect.objectContaining({ operationId, fromFreeze: true }),
    expect.any(Function),
  )

  expect(ports.acknowledge).toHaveBeenCalledWith(
    operationId,
    'published',
    created.settings_revision,
  )
})

it('发布明确回滚、模板转换失败都不保留冻结命令或刷新候选', async () => {
  const { ports, submit, invalidateVersionPages } = fixture()

  ports.projectFreeze.mockRejectedValueOnce(Error('模板错误'))
  await expect(submit()).rejects.toThrow('模板错误')
  expect(ports.insert).not.toHaveBeenCalled()
  ports.insert.mockRejectedValueOnce(new ShareInsertRejected('命令无效'))
  await expect(submit()).rejects.toThrow('命令无效')
  expect(invalidateVersionPages).not.toHaveBeenCalled()
  await submit()
  expect(invalidateVersionPages).toHaveBeenCalledOnce()
  expect(ports.inspect).not.toHaveBeenCalled()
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

it('冻结回执未知只复用同一意图，成功后的下一次正式投递分配新操作号', async () => {
  const { ports, submit, invalidateVersionPages } = fixture()

  ports.insert.mockRejectedValueOnce(Error('中断'))

  await expect(submit({ label: '首次' })).rejects.toMatchObject({
    phase: 'freeze-unknown',
  })

  expect(ports.insert).toHaveBeenCalledOnce()
  expect(invalidateVersionPages).not.toHaveBeenCalled()

  const operationId = ports.projectFreeze.mock.calls[0][0].command.operationId

  await expect(submit()).rejects.toMatchObject({
    phase: 'freeze-unknown',
    operationId,
  })

  expect(ports.projectFreeze).toHaveBeenCalledOnce()
  await submit({ recovery: { kind: 'retry', operationId } })
  await submit()

  const [one, retry, next] = ports.projectFreeze.mock.calls.map(
    ([p]) => p.command,
  )

  expect(retry).toEqual(one)
  expect(retry.versionName).toBe('首次')
  expect(next.operationId).not.toBe(one.operationId)
  expect(ports.prepareFreeze).toHaveBeenCalledTimes(2)
  expect(invalidateVersionPages).toHaveBeenCalledTimes(2)
})

it('回执未知时主动改用最新内容，放弃旧操作号但不删除可能已写入的版本', async () => {
  const { ports, submit } = fixture()

  ports.insert.mockRejectedValueOnce(Error('回执丢失'))

  await expect(submit({ label: '原稿' })).rejects.toMatchObject({
    phase: 'freeze-unknown',
  })

  const operationId = ports.projectFreeze.mock.calls[0][0].command.operationId

  await submit({ recovery: { kind: 'replace', operationId } })

  expect(ports.projectFreeze.mock.calls[1][0].replaceOperationId).toBe(
    operationId,
  )

  const [original, restarted] = ports.projectFreeze.mock.calls.map(
    ([p]) => p.command,
  )

  expect(restarted.operationId).not.toBe(original.operationId)
  expect(restarted.versionName).toBe('用于正式投递的版本')
  expect(ports.prepareFreeze).toHaveBeenCalledTimes(2)
  expect(ports.insert).toHaveBeenCalledTimes(2)
})

it('冻结前读取失败不登记，冻结后切号再返回不接续旧操作', async () => {
  const { ports, submit, switchAccounts } = fixture()

  ports.prepareFreeze.mockRejectedValueOnce(Error('读取失败'))
  await expect(submit()).rejects.toThrow('读取失败')
  expect(ports.projectFreeze).not.toHaveBeenCalled()
  ports.insert.mockRejectedValueOnce(Error('回执断开'))
  await expect(submit()).rejects.toMatchObject({ phase: 'freeze-unknown' })

  const operationId = ports.projectFreeze.mock.calls[0][0].command.operationId

  switchAccounts()

  await expect(
    submit({ recovery: { kind: 'retry', operationId } }),
  ).rejects.toMatchObject({
    phase: 'freeze-unavailable',
  })

  expect(ports.projectFreeze).toHaveBeenCalledOnce()
  await submit()

  expect(ports.projectFreeze.mock.calls[0][0].command.operationId).not.toEqual(
    ports.projectFreeze.mock.calls[1][0].command.operationId,
  )
})

it('重试标识必须属于当前简历、岗位和来源，不得跨目标或将未确认命令当作已冻结原稿', async () => {
  const { ports, submit, state } = fixture()

  ports.insert.mockRejectedValueOnce(Error('回执断开'))
  await expect(submit()).rejects.toMatchObject({ phase: 'freeze-unknown' })

  const operationId = ports.projectFreeze.mock.calls[0][0].command.operationId
  const recovery = { kind: 'retry' as const, operationId }

  for (const options of [
    { recovery: { ...recovery, operationId: 'stale' } },
    { recovery, jobId: 'job' },
    { recovery: { kind: 'recover' as const, operationId } },
  ])
    await expect(submit(options)).rejects.toMatchObject({
      phase: 'freeze-unavailable',
    })

  await expect(
    state().createRelease('other', currentInput, { ...settings, recovery }),
  ).rejects.toMatchObject({ phase: 'freeze-unavailable' })

  await expect(
    state().createRelease('resume', historyInput, { ...settings, recovery }),
  ).rejects.toMatchObject({ phase: 'freeze-unavailable' })

  expect(ports.projectFreeze).toHaveBeenCalledOnce()
  expect(ports.insert).toHaveBeenCalledOnce()
  await submit({ recovery })
  expect(ports.insert).toHaveBeenCalledTimes(2)
})
