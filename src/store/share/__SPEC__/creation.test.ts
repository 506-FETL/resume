import { expect, it, vi } from 'vitest'
import { deferred } from '../../../../tests/support/vitest/deferred'
import { VersionFreezeRejected } from '@/modules/resume/contracts/history'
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
  ShareActivationRejected,
  SharePasswordRequired,
  type PublicationCheckpoint,
  UnknownActivationResult,
} from '@/modules/share/contracts/publication'
import type { CreateShareOptions } from '@/modules/share/contracts/share.types'
import { createShareStore } from '../state'

const password = '本地测试'
const settings = { purpose: 'application' as const }

function fixture() {
  const ports = creationPorts()
  const invalidateVersionPages = vi.fn()
  const createResumeShareRelease = bindReleaseCreation(ports)

  const owner = {
    setResumeShareActive: vi.fn(),
    updateResumeShareSettings: vi.fn(),
    archiveResumeShare: vi.fn(),
    deleteResumeShare: vi.fn(),
    getResumeShareRecord: vi.fn(),
  }

  const listResumeShares = vi.fn(async () => [created])

  const store = createShareStore({
    currentOwner: () => 'owner',
    invalidateVersionPages,
    listResumeShares,
    readShareManagementPage: vi.fn(),
    readShareManagementCounts: vi.fn(),
    clearOptionPages: vi.fn(),
    loadCreation: async () => ({ createResumeShareRelease }),
    loadOwnerActions: async () => owner,
    loadPublication: vi.fn(),
  })

  const state = store.useShareStore.getState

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
  const result = deferred<typeof frozen>()

  ports.freezeSaved.mockImplementationOnce(() => {
    started.resolve()

    return result.promise
  })

  const pending = submit({ password })

  await started.promise
  await expect(submit()).rejects.toThrow('创建中')
  switchAccounts()
  result.resolve(frozen)
  await expect(pending).rejects.toThrow('登录状态')
  expect(ports.insert).not.toHaveBeenCalled()
  expect(ports.activate).not.toHaveBeenCalled()
  expect(invalidateVersionPages).not.toHaveBeenCalled()

  await submit()
  expect(ports.freezeSaved).toHaveBeenCalledTimes(2)
  expect(ports.insert).toHaveBeenCalledOnce()
})

it('旧账户创建成功后不能再激活，激活失败后也不能跨代次删除', async () => {
  const { ports, submit, switchAccounts } = fixture()

  ports.insert.mockImplementationOnce(async () => {
    switchAccounts()

    return 'share'
  })

  await expect(submit({ password })).rejects.toThrow('登录状态')
  expect(ports.activate).not.toHaveBeenCalled()

  ports.activate.mockImplementationOnce(async () => {
    switchAccounts()

    throw Error('旧账户密码设置失败')
  })

  await expect(submit({ password })).rejects.toThrow('登录状态')
  expect(ports.cancelPending).not.toHaveBeenCalled()
  expect(ports.read).not.toHaveBeenCalled()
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

it('冻结后立即刷新候选，创建超时后必须让用户核对服务端记录，不重复冻结或自动确认', async () => {
  const { ports, submit, retry, state, invalidateVersionPages } = fixture()

  ports.insert.mockImplementationOnce(async () => {
    expect(invalidateVersionPages).toHaveBeenCalledExactlyOnceWith('resume')

    throw Error('发布超时')
  })

  await expect(submit()).rejects.toMatchObject({
    phase: 'insert-unknown',
    frozen: frozen.source,
  })

  const operationId = ports.insert.mock.calls[0][2].operationId

  expect(operationId).toBe(
    ports.freezeSaved.mock.calls[0][0].command.operationId,
  )

  const existing = published(operationId)

  ports.inspect.mockResolvedValue(existing)

  for (const send of [submit, retry]) {
    await expect(send()).rejects.toMatchObject({
      phase: 'existing',
      checkpoint: existing,
      operationId,
    })
  }

  expect(ports.inspect).toHaveBeenLastCalledWith(
    expect.objectContaining({
      resumeId: 'resume',
      kind: 'history',
      versionId: frozen.versionId,
    }),
  )

  expect(ports.freezeSaved).toHaveBeenCalledOnce()
  expect(ports.insert).toHaveBeenCalledOnce()
  expect(ports.acknowledge).not.toHaveBeenCalled()
  expect(ports.cancelPending).not.toHaveBeenCalled()
  expect(invalidateVersionPages).toHaveBeenCalledOnce()
  expect(state().shares).toEqual([])
})

it('创建结果未知且本端没有看见链接，服务端的删除回执不能自动消费，确认后改用新地址', async () => {
  const { ports, submit, retry } = fixture()

  ports.insert.mockRejectedValueOnce(Error('网络错误'))
  await expect(submit()).rejects.toThrow('已保存历史版本 V2')

  const operationId = ports.insert.mock.calls[0][2].operationId

  ports.inspect.mockResolvedValueOnce({ phase: 'removed', operationId })
  await expect(retry()).rejects.toMatchObject({ phase: 'removed', operationId })
  expect(ports.acknowledge).not.toHaveBeenCalled()
  expect(ports.issueToken).toHaveBeenCalledOnce()

  ports.issueToken.mockReturnValueOnce('replacement')
  ports.read.mockResolvedValueOnce({ ...created, token: 'replacement' })
  await retry()
  expect(ports.freezeSaved).toHaveBeenCalledOnce()

  expect(
    ports.insert.mock.calls.map(([, release, { token }]) => [
      release.versionId,
      token,
    ]),
  ).toEqual([
    [8, 'fixture'],
    [8, 'replacement'],
  ])

  expect(ports.insert.mock.calls[1][2].operationId).not.toBe(operationId)
  await submit()
  expect(ports.freezeSaved).toHaveBeenCalledTimes(2)
})

it('激活后无法回读，换密码再次提交不能将旧链接冒充为新结果，也不能再次启用', async () => {
  const { ports, submit } = fixture()

  ports.read.mockRejectedValueOnce(Error('回读中断'))

  await expect(submit({ password })).rejects.toMatchObject({
    phase: 'read-unknown',
  })

  const operationId = ports.insert.mock.calls[0][2].operationId

  expect(ports.activate).toHaveBeenCalledExactlyOnceWith(
    'share',
    { activationOperationId: operationId, password },
    expect.any(Function),
  )

  ports.inspect.mockResolvedValueOnce(published(operationId, { active: false }))

  await expect(submit({ password: '修改后的密码' })).rejects.toMatchObject({
    phase: 'existing',
    checkpoint: { active: false },
  })

  expect(ports.cancelPending).not.toHaveBeenCalled()
  expect(ports.activate).toHaveBeenCalledOnce()
  expect(ports.insert).toHaveBeenCalledOnce()
})

it('跨会话恢复冻结结果，先展示版本，确认原操作号后取回旧版本，不再次读取或冻结当前正文', async () => {
  const { ports, submit, switchAccounts, invalidateVersionPages } = fixture()

  ports.freezeSaved.mockRejectedValueOnce(Error('断开'))
  await expect(submit()).rejects.toMatchObject({ phase: 'freeze-unknown' })

  const operationId = ports.freezeSaved.mock.calls[0][0].command.operationId
  const saved = checkpoint(operationId)

  switchAccounts()
  ports.inspect.mockResolvedValue(saved)

  await expect(submit()).rejects.toMatchObject({
    phase: 'recovered',
    frozen: frozen.source,
    resumeAction: { kind: 'recover', operationId },
  })

  expect(ports.recoverFrozen).not.toHaveBeenCalled()

  await expect(
    submit({ recovery: { kind: 'recover', operationId: '旧编号' } }),
  ).rejects.toMatchObject({ phase: 'freeze-unavailable' })

  expect(ports.insert).not.toHaveBeenCalled()
  await submit({ recovery: { kind: 'recover', operationId } })

  expect(ports.recoverFrozen).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      ownerId: 'owner',
      resumeId: 'resume',
      kind: 'freeze',
    }),
    saved,
  )

  expect(ports.prepareFreeze).toHaveBeenCalledOnce()
  expect(ports.freezeSaved).toHaveBeenCalledOnce()

  expect(ports.insert.mock.calls[0][2]).toMatchObject({
    operationId,
    fromFreeze: true,
  })

  expect(ports.acknowledge).toHaveBeenCalledExactlyOnceWith(
    operationId,
    'published',
    created.settings_revision,
  )

  expect(invalidateVersionPages).toHaveBeenCalledOnce()
})

it('模板转换失败也立即通知候选，随后凭已冻结版本回执恢复', async () => {
  const { ports, submit, invalidateVersionPages } = fixture()

  ports.freezeSaved.mockImplementationOnce(async (_pending, progress) => {
    if (frozen.source.kind !== 'history') throw Error('测试版本无效')

    progress.onFrozen(frozen.source)
    expect(invalidateVersionPages).toHaveBeenCalledWith('resume')

    throw Error('模板不可用')
  })

  await expect(submit()).rejects.toMatchObject({
    phase: 'frozen',
    frozen: frozen.source,
  })

  expect(ports.insert).not.toHaveBeenCalled()

  const operationId = ports.freezeSaved.mock.calls[0][0].command.operationId

  ports.inspect.mockResolvedValueOnce(checkpoint(operationId))
  await submit({ recovery: { kind: 'recover', operationId } })
  expect(ports.freezeSaved).toHaveBeenCalledOnce()
  expect(ports.recoverFrozen).toHaveBeenCalledOnce()
})

it('明确拒绝创建可恢复固定版本，只有明确拒绝首次设密才允许按原操作清理', async () => {
  const { ports, submit, retry } = fixture()

  ports.insert.mockRejectedValueOnce(new ShareInsertRejected('请求无效'))
  await expect(submit()).rejects.toMatchObject({ phase: 'frozen' })

  const first = ports.insert.mock.calls[0][2].operationId

  ports.inspect.mockResolvedValueOnce(checkpoint(first))
  await submit({ recovery: { kind: 'recover', operationId: first } })
  expect(ports.cancelPending).not.toHaveBeenCalled()

  ports.activate.mockRejectedValueOnce(new ShareActivationRejected('密码无效'))
  await expect(submit({ password })).rejects.toMatchObject({ phase: 'frozen' })

  const operationId = ports.insert.mock.calls[2][2].operationId

  expect(ports.cancelPending).toHaveBeenCalledExactlyOnceWith(
    created.id,
    operationId,
  )

  expect(ports.acknowledge).toHaveBeenLastCalledWith(
    operationId,
    'removed',
    null,
  )

  await retry()
  expect(ports.freezeSaved).toHaveBeenCalledTimes(2)
})

it('创建加密链接的回执丢失时，仅报告待设密状态，不自动补密码、删除或创建', async () => {
  const { ports, submit, retry } = fixture()

  ports.insert.mockRejectedValueOnce(Error('创建超时'))

  await expect(submit({ password })).rejects.toMatchObject({
    phase: 'insert-unknown',
  })

  const operationId = ports.insert.mock.calls[0][2].operationId

  const record = published(operationId, {
    active: false,
    passwordPending: true,
  })

  ports.inspect.mockResolvedValueOnce(record)

  await expect(retry()).rejects.toMatchObject({
    phase: 'existing',
    checkpoint: record,
  })

  expect(ports.activate).not.toHaveBeenCalled()
  expect(ports.cancelPending).not.toHaveBeenCalled()
  expect(ports.insert).toHaveBeenCalledOnce()
  expect(ports.freezeSaved).toHaveBeenCalledOnce()
})

it('首次激活中断后不能移除未设置的密码，服务端要求设密时保留停用，回读密码后用新修订启用', async () => {
  const { ports, owner, store, state, submit } = fixture()

  ports.activate.mockRejectedValueOnce(new UnknownActivationResult())

  await expect(submit({ password })).rejects.toMatchObject({
    phase: 'activation-unknown',
  })

  expect(ports.cancelPending).not.toHaveBeenCalled()

  const waiting = { ...created, is_active: false }

  store.useShareStore.setState({ pageShares: [waiting] })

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

  owner.updateResumeShareSettings.mockResolvedValueOnce(2)
  owner.getResumeShareRecord.mockResolvedValueOnce(secured)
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

it('创建回执丢失，列表确认后永久删除，再选同一历史版本必须使用新地址', async () => {
  const { ports, submit, retry, store, state, owner } = fixture()

  ports.insert.mockRejectedValueOnce(Error('请求超时'))
  await expect(submit()).rejects.toMatchObject({ phase: 'insert-unknown' })
  store.useShareStore.setState({ openForResumeId: 'resume' })
  await state().loadDialogShares('resume')
  expect(state().shares).toEqual([created])
  await state().remove(created)

  expect(owner.deleteResumeShare).toHaveBeenCalledExactlyOnceWith(
    created.id,
    created.settings_revision,
  )

  expect(state().shares).toEqual([])
  ports.issueToken.mockReturnValueOnce('fresh')
  ports.read.mockResolvedValueOnce({ ...created, token: 'fresh' })
  await retry()

  expect(ports.insert.mock.calls.map(([, , options]) => options.token)).toEqual(
    ['fixture', 'fresh'],
  )
})

it('列表曾确认创建，其他设备删除后即使查不到回执也不能重用原地址', async () => {
  const { ports, submit, retry, store, state, listResumeShares } = fixture()

  ports.insert.mockRejectedValueOnce(Error('请求超时'))
  await expect(submit()).rejects.toMatchObject({ phase: 'insert-unknown' })
  store.useShareStore.setState({ openForResumeId: 'resume' })
  await state().loadDialogShares('resume')
  listResumeShares.mockResolvedValueOnce([])
  await state().loadDialogShares('resume')
  await expect(retry()).rejects.toMatchObject({ phase: 'changed' })
  expect(ports.insert).toHaveBeenCalledOnce()
})

it('冻结回执未知只复用同一意图，成功后的下一次正式投递分配新操作号', async () => {
  const { ports, submit, invalidateVersionPages } = fixture()

  ports.freezeSaved.mockRejectedValueOnce(Error('中断'))

  await expect(submit({ label: '首次' })).rejects.toMatchObject({
    phase: 'freeze-unknown',
  })

  expect(ports.insert).not.toHaveBeenCalled()
  expect(invalidateVersionPages).not.toHaveBeenCalled()

  const operationId = ports.freezeSaved.mock.calls[0][0].command.operationId

  await expect(submit()).rejects.toMatchObject({
    phase: 'freeze-unknown',
    operationId,
  })

  expect(ports.freezeSaved).toHaveBeenCalledOnce()
  await submit({ recovery: { kind: 'retry', operationId } })
  await submit()

  const [one, retry, next] = ports.freezeSaved.mock.calls.map(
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

  ports.freezeSaved.mockRejectedValueOnce(Error('回执丢失'))

  await expect(submit({ label: '原稿' })).rejects.toMatchObject({
    phase: 'freeze-unknown',
  })

  const operationId = ports.freezeSaved.mock.calls[0][0].command.operationId

  await submit({ recovery: { kind: 'replace', operationId } })

  expect(ports.freezeSaved.mock.calls[1][0].replaceOperationId).toBe(
    operationId,
  )

  const [original, restarted] = ports.freezeSaved.mock.calls.map(
    ([p]) => p.command,
  )

  expect(restarted.operationId).not.toBe(original.operationId)
  expect(restarted.versionName).toBe('用于正式投递的版本')
  expect(ports.prepareFreeze).toHaveBeenCalledTimes(2)
  expect(ports.cancelPending).not.toHaveBeenCalled()
  expect(ports.insert).toHaveBeenCalledOnce()
})

it('冻结前读取失败不登记，冻结后切号再返回不接续旧操作', async () => {
  const { ports, submit, switchAccounts } = fixture()

  ports.prepareFreeze.mockRejectedValueOnce(Error('读取失败'))
  await expect(submit()).rejects.toThrow('读取失败')
  expect(ports.freezeSaved).not.toHaveBeenCalled()
  ports.freezeSaved.mockRejectedValueOnce(Error('回执断开'))
  await expect(submit()).rejects.toMatchObject({ phase: 'freeze-unknown' })

  const operationId = ports.freezeSaved.mock.calls[0][0].command.operationId

  switchAccounts()

  await expect(
    submit({ recovery: { kind: 'retry', operationId } }),
  ).rejects.toMatchObject({
    phase: 'freeze-unavailable',
  })

  expect(ports.freezeSaved).toHaveBeenCalledOnce()
  await submit()

  expect(ports.freezeSaved.mock.calls[0][0].command.operationId).not.toEqual(
    ports.freezeSaved.mock.calls[1][0].command.operationId,
  )
})

it.each(['removed', 'conflict'] as const)(
  '明确拒绝重放 %s 时，拒绝旧操作号，新提交才重新冻结',
  async (reason) => {
    const { ports, submit } = fixture()

    ports.freezeSaved
      .mockRejectedValueOnce(Error('中断'))
      .mockRejectedValueOnce(new VersionFreezeRejected(reason, '不可用'))

    await expect(submit()).rejects.toMatchObject({ phase: 'freeze-unknown' })

    const operationId = ports.freezeSaved.mock.calls[0][0].command.operationId

    await expect(
      submit({ recovery: { kind: 'retry', operationId } }),
    ).rejects.toMatchObject({
      phase: 'freeze-unavailable',
    })

    await expect(
      submit({ recovery: { kind: 'retry', operationId } }),
    ).rejects.toMatchObject({
      phase: 'freeze-unavailable',
    })

    expect(ports.freezeSaved).toHaveBeenCalledTimes(2)
    expect(ports.insert).not.toHaveBeenCalled()
    await submit()

    const [first, retry, restart] = ports.freezeSaved.mock.calls.map(
      ([p]) => p.command.operationId,
    )

    expect(retry).toBe(first)
    expect(restart).not.toBe(first)
    expect(ports.insert).toHaveBeenCalledOnce()
  },
)

it.each(['invalid', 'rolled-back'] as const)(
  '首次明确拒绝冻结 %s 允许修正命令，已未知的重试被拒绝不能遗失原命令',
  async (reason) => {
    const { ports, submit } = fixture()

    ports.freezeSaved
      .mockRejectedValueOnce(new VersionFreezeRejected(reason, '错误参数'))
      .mockRejectedValueOnce(Error('中断'))
      .mockRejectedValueOnce(new VersionFreezeRejected(reason, '不可访问'))

    await expect(submit()).rejects.toThrow('错误参数')
    await expect(submit()).rejects.toMatchObject({ phase: 'freeze-unknown' })

    const operationId = ports.freezeSaved.mock.calls[1][0].command.operationId

    await expect(
      submit({ recovery: { kind: 'retry', operationId } }),
    ).rejects.toThrow('不可访问')

    await submit({ recovery: { kind: 'retry', operationId } })

    const [first, second, third, last] = ports.freezeSaved.mock.calls.map(
      ([p]) => p.command.operationId,
    )

    expect(first).not.toBe(second)
    expect(third).toBe(second)
    expect(last).toBe(second)
  },
)

it('管理页确认密码后主动移除并停用，旧创建意图不能再次补激活或加锁', async () => {
  const { ports, owner, store, state, submit } = fixture()

  ports.read.mockRejectedValueOnce(Error('回读失败'))

  await expect(submit({ password })).rejects.toMatchObject({
    phase: 'read-unknown',
  })

  const active = { ...created, has_password: true, settings_revision: 2 }
  const unprotected = { ...active, has_password: false, settings_revision: 3 }

  store.useShareStore.setState({ pageShares: [active] })
  owner.updateResumeShareSettings.mockResolvedValueOnce(3)
  owner.getResumeShareRecord.mockResolvedValueOnce(unprotected)

  await state().updateSettings(active, {
    label: null,
    expiresAt: null,
    password: null,
    allowComments: false,
  })

  expect(owner.updateResumeShareSettings).toHaveBeenCalledExactlyOnceWith(
    created.id,
    { expectedRevision: 2, changes: { password: null } },
    expect.any(Function),
  )

  expect(state().pageShares[0]).toEqual(unprotected)

  owner.setResumeShareActive.mockResolvedValueOnce({
    is_active: false,
    settings_revision: 4,
  })

  await state().setActive(state().pageShares[0], false)

  const operationId = ports.insert.mock.calls[0][2].operationId

  ports.inspect.mockResolvedValueOnce(
    published(operationId, { settingsRevision: 4, active: false }),
  )

  await expect(submit({ password })).rejects.toMatchObject({
    phase: 'existing',
  })

  expect(ports.activate).toHaveBeenCalledOnce()
  expect(ports.insert).toHaveBeenCalledOnce()

  expect(state().pageShares[0]).toMatchObject({
    has_password: false,
    is_active: false,
    settings_revision: 4,
  })
})

it('重试标识必须属于当前简历、岗位和来源，不得跨目标或将未确认命令当作已冻结原稿', async () => {
  const { ports, submit, state } = fixture()

  ports.freezeSaved.mockRejectedValueOnce(Error('回执断开'))
  await expect(submit()).rejects.toMatchObject({ phase: 'freeze-unknown' })

  const operationId = ports.freezeSaved.mock.calls[0][0].command.operationId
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

  expect(ports.freezeSaved).toHaveBeenCalledOnce()
  expect(ports.insert).not.toHaveBeenCalled()
  await submit({ recovery })
  expect(ports.insert).toHaveBeenCalledOnce()
})
