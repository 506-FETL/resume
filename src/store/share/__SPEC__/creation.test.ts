import { expect, it, vi } from 'vitest'
import { deferred } from '../../../../tests/support/vitest/deferred'
import { bindReleaseCreation } from '@/modules/share/application/create-release'
import {
  created,
  frozen,
  creationPorts,
} from '@/modules/share/application/__SPEC__/fixtures'
import {
  ShareInsertRejected,
  UnknownActivationResult,
} from '@/modules/share/contracts/publication'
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

  const submit = (options = {}) =>
    state().createRelease('resume', 'saved-current', {
      ...settings,
      ...options,
    })

  const retry = () => state().createRelease('resume', frozen, settings)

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
  expect(ports.remove).not.toHaveBeenCalled()
  expect(ports.read).not.toHaveBeenCalled()
})

it('冻结落库即失效，创建超时再次提交先核实，已有记录直接取回且不重复冻结', async () => {
  const { ports, submit, retry, state, invalidateVersionPages } = fixture()

  ports.insert.mockImplementationOnce(async () => {
    expect(invalidateVersionPages).toHaveBeenCalledExactlyOnceWith('resume')

    throw Error('发布超时')
  })

  await expect(submit()).rejects.toMatchObject({
    phase: 'insert-unknown',
    frozen: frozen.source,
  })

  expect(ports.findByToken).not.toHaveBeenCalled()
  expect(ports.remove).not.toHaveBeenCalled()

  ports.findByToken.mockResolvedValueOnce(created)
  await retry()
  expect(ports.findByToken).toHaveBeenCalledExactlyOnceWith('resume', 'fixture')
  expect(ports.freezeSaved).toHaveBeenCalledOnce()
  expect(ports.insert).toHaveBeenCalledOnce()
  expect(invalidateVersionPages).toHaveBeenCalledOnce()
  expect(state().shares).toEqual([])
})

it('创建结果未知且本端从未看到链接，其他设备可能已删除，核实后再次确认才换地址创建', async () => {
  const { ports, submit, retry } = fixture()

  ports.insert.mockRejectedValueOnce(Error('网络错误'))

  await expect(submit()).rejects.toThrow('已保存历史版本 V2')

  await expect(retry()).rejects.toMatchObject({
    phase: 'removed',
    frozen: frozen.source,
  })

  expect(ports.insert).toHaveBeenCalledOnce()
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

  await submit()
  expect(ports.freezeSaved).toHaveBeenCalledTimes(2)
})

it('激活后暂时无法回读时不删除，无法确认密码时不把已有链接冒充为新结果', async () => {
  const { ports, submit } = fixture()

  ports.read.mockRejectedValueOnce(Error('回读中断'))

  await expect(submit({ password })).rejects.toMatchObject({
    phase: 'read-unknown',
  })

  expect(ports.remove).not.toHaveBeenCalled()

  ports.findByToken.mockResolvedValueOnce({ ...created, has_password: true })

  await expect(submit({ password: '修改后的密码' })).rejects.toMatchObject({
    phase: 'existing',
  })

  expect(ports.activate).toHaveBeenCalledOnce()
  expect(ports.insert).toHaveBeenCalledOnce()
})

it('模板转换失败也立即通知候选，并可重新选择固定版本', async () => {
  const { ports, submit, retry, invalidateVersionPages } = fixture()

  ports.freezeSaved.mockImplementationOnce(
    async (_id, _name, _job, progress) => {
      if (frozen.source.kind !== 'history') throw Error('测试版本无效')

      progress.onFrozen(frozen.source)
      expect(invalidateVersionPages).toHaveBeenCalledWith('resume')

      throw Error('模板不可用')
    },
  )

  await expect(submit()).rejects.toMatchObject({
    phase: 'frozen',
    frozen: frozen.source,
  })

  expect(ports.insert).not.toHaveBeenCalled()
  await retry()
  expect(ports.freezeSaved).toHaveBeenCalledOnce()
  expect(ports.findByToken).not.toHaveBeenCalled()
})

it('服务端明确拒绝创建时复用固定版本，确认清理后的密码失败也保留历史', async () => {
  const { ports, submit, retry } = fixture()

  ports.insert.mockRejectedValueOnce(new ShareInsertRejected('请求无效'))
  await expect(submit()).rejects.toMatchObject({ phase: 'frozen' })
  await retry()
  expect(ports.findByToken).not.toHaveBeenCalled()

  ports.activate.mockRejectedValueOnce(Error('密码无效'))
  await expect(submit({ password })).rejects.toMatchObject({ phase: 'frozen' })
  expect(ports.remove).toHaveBeenCalledExactlyOnceWith('share')
  await retry()
  expect(ports.freezeSaved).toHaveBeenCalledTimes(2)
  expect(ports.findByToken).not.toHaveBeenCalled()
})

it('创建加密链接的回执丢失时，核实同一条未激活记录后只补密码，不重复创建', async () => {
  const { ports, submit, state } = fixture()

  ports.insert.mockRejectedValueOnce(Error('创建超时'))

  await expect(submit({ password })).rejects.toMatchObject({
    phase: 'insert-unknown',
  })

  expect(ports.activate).not.toHaveBeenCalled()

  ports.findByToken.mockResolvedValueOnce({ ...created, is_active: false })
  ports.read.mockResolvedValueOnce({ ...created, has_password: true })
  await state().createRelease('resume', frozen, { ...settings, password })

  expect(ports.freezeSaved).toHaveBeenCalledOnce()
  expect(ports.insert).toHaveBeenCalledOnce()

  expect(ports.activate).toHaveBeenCalledExactlyOnceWith(
    created.id,
    expect.objectContaining({ password, activate: true }),
    expect.any(Function),
  )
})

it('激活结果未确认时不自动启用已停用链接', async () => {
  const { ports, submit, state } = fixture()

  ports.read.mockRejectedValueOnce(Error('回读超时'))

  await expect(submit({ password })).rejects.toMatchObject({
    phase: 'read-unknown',
  })

  ports.findByToken.mockResolvedValueOnce({ ...created, is_active: false })

  await expect(
    state().createRelease('resume', frozen, { ...settings, password }),
  ).rejects.toMatchObject({ phase: 'existing' })

  expect(ports.activate).toHaveBeenCalledOnce()
  expect(ports.insert).toHaveBeenCalledOnce()
})

it('首次激活断网后，列表回读出的停用链接需先补设并核实密码才能直接启用', async () => {
  const { ports, owner, store, state, submit } = fixture()

  ports.activate.mockRejectedValueOnce(new UnknownActivationResult())

  await expect(submit({ password })).rejects.toMatchObject({
    phase: 'activation-unknown',
  })

  store.useShareStore.setState({
    pageShares: [{ ...created, is_active: false }],
  })

  await expect(state().setActive(created.id, true)).rejects.toThrow('访问密码')
  expect(owner.setResumeShareActive).not.toHaveBeenCalled()

  const update = () =>
    state().updateSettings(created.id, {
      label: null,
      expiresAt: null,
      password,
      allowComments: false,
    })

  owner.updateResumeShareSettings.mockRejectedValueOnce(Error('核实失败'))
  await expect(update()).rejects.toThrow('核实失败')
  await expect(state().setActive(created.id, true)).rejects.toThrow('访问密码')

  await update()

  expect(owner.updateResumeShareSettings).toHaveBeenLastCalledWith(
    created.id,
    expect.objectContaining({ password }),
    expect.any(Function),
    true,
  )

  owner.setResumeShareActive.mockResolvedValueOnce({
    is_active: true,
    has_password: true,
  })

  await state().setActive(created.id, true)

  expect(state().pageShares[0]).toMatchObject({
    is_active: true,
    has_password: true,
  })
})

it('创建回执丢失，列表确认链接后再永久删除，选同一版本新建必须换地址', async () => {
  const { ports, submit, retry, store, state, owner } = fixture()

  ports.insert.mockRejectedValueOnce(Error('请求超时'))
  await expect(submit()).rejects.toMatchObject({ phase: 'insert-unknown' })
  store.useShareStore.setState({ openForResumeId: 'resume' })
  await state().loadDialogShares('resume')
  expect(state().shares).toEqual([created])

  await state().remove(created.id)
  expect(owner.deleteResumeShare).toHaveBeenCalledWith(created.id)
  expect(state().shares).toEqual([])

  ports.issueToken.mockReturnValueOnce('fresh')
  ports.read.mockResolvedValueOnce({ ...created, token: 'fresh' })
  await retry()
  expect(ports.freezeSaved).toHaveBeenCalledOnce()

  expect(
    ports.insert.mock.calls.map(([, , settings]) => settings.token),
  ).toEqual(['fixture', 'fresh'])
})

it('列表曾确认创建，其他终端删除后再次查无记录也不能重用原地址', async () => {
  const { ports, submit, retry, store, state, listResumeShares } = fixture()

  ports.insert.mockRejectedValueOnce(Error('请求超时'))
  await expect(submit()).rejects.toMatchObject({ phase: 'insert-unknown' })
  store.useShareStore.setState({ openForResumeId: 'resume' })
  await state().loadDialogShares('resume')
  listResumeShares.mockResolvedValueOnce([])
  await state().loadDialogShares('resume')

  await expect(retry()).rejects.toMatchObject({ phase: 'removed' })
  expect(ports.insert).toHaveBeenCalledOnce()
})
