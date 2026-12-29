// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import {
  doc,
  form,
  get,
  invite,
  connectGuest,
  invoke,
  leave,
  ok,
  params,
  rich,
} from './session-fixture'
import { useCollaborationStore as useStore } from '@/modules/collaboration/store/session'
import { connectDocumentSession } from '@/modules/collaboration/adapters/connections'
import { cleanupSession } from '@/modules/collaboration/store/session/lifecycle/lifecycle'
import { createHostConnector } from '@/modules/collaboration/store/session/host/host-connection'
import type { SessionRuntime } from '@/modules/collaboration/store/session/types'

function deferred<T>() {
  let resolve!: (result: T) => void, reject!: (reason: Error) => void

  const promise = new Promise<T>((accept, fail) => {
    resolve = accept
    reject = fail
  })

  return { resolve, reject, promise }
}

it('文档未初始化或缺少租约时不连接实时通道', async () => {
  doc.getHandle.mockReturnValueOnce(false)
  await expect(get().startSharing(params)).rejects.toThrow('文档尚未初始化')

  const options = {
    ...invite,
    role: 'host' as const,
    getState: get,
    setState: useStore.setState,
    isCurrentSession: () => true,
  }

  await expect(
    connectDocumentSession({ ...options, getDocumentManager: () => null }),
  ).rejects.toThrow('文档尚未初始化')

  await expect(
    connectDocumentSession({
      ...options,
      getDocumentManager: () => doc,
    }),
  ).rejects.toThrow('协作租约尚未就绪')

  expect(doc.enableCollaboration).not.toHaveBeenCalled()
})

it('邀请连接中屏蔽另一次开启或恢复，已连接后再发起会先关闭旧会话', async () => {
  useStore.setState({ isConnecting: true, phase: 'connecting' })
  await get().startSharing(params)
  await get().resumeHosting(invite)
  expect(invoke).not.toHaveBeenCalled()
  useStore.setState({ isConnecting: false, phase: 'idle' })
  await get().resumeHosting(invite)
  get().handleRemoteShareEnd()
  expect(get().sessionId).toBe('invite')
  await get().startSharing(params)
  expect(leave()[0].sessionId).toBe('invite')
  expect(get().sessionId).not.toBe('invite')
})

it('富文本模块尚未返回就取消开启，不再执行快照保存', async () => {
  const start = get().startSharing(params)

  const failed = expect(start).rejects.toMatchObject({
    code: 'session_changed',
  })

  await get().stopSharing({ bestEffort: true })
  await failed
  expect(form.syncToSupabase).not.toHaveBeenCalled()
})

it('保存过程中关闭，迟到的保存结果不得注册租约', async () => {
  const started = deferred<void>(),
    saved = deferred<void>()

  form.syncToSupabase.mockImplementationOnce(() => {
    started.resolve()

    return saved.promise
  })

  const start = get().startSharing(params)

  await started.promise
  await get().stopSharing({ bestEffort: true })
  saved.resolve()
  await expect(start).rejects.toMatchObject({ code: 'session_changed' })
  expect(invoke.mock.calls).toHaveLength(1)
  expect(leave()).toHaveLength(1)
})

it('主持鉴权结果迟到，不会重新连接已取消的会话', async () => {
  const started = deferred<void>(),
    response = deferred<unknown>()

  invoke.mockImplementationOnce(() => {
    started.resolve()

    return response.promise
  })

  const start = get().startSharing(params)

  await started.promise
  await get().stopSharing({ bestEffort: true })
  response.resolve(ok({ protocolVersion: 2, hostLeaseId: 'late' }))
  await expect(start).rejects.toMatchObject({ code: 'session_changed' })
  expect(doc.enableCollaboration).not.toHaveBeenCalled()
  expect(get().phase).toBe('idle')
})

it('已过期的启动尝试和清理回调都不覆盖当前会话', async () => {
  const runtime: SessionRuntime = {
    readDocument: () =>
      form as unknown as ReturnType<SessionRuntime['readDocument']>,
    generation: 1,
    pendingGuestMembership: null,
    richTextStore: null,
    stopLeaseMonitor: null,
  }

  const connect = createHostConnector(
    runtime,
    { activeOperation: null, pendingAttempt: null },
    useStore.setState,
    get,
  )

  await expect(
    connect(invite, {
      saveSnapshot: true,
      seedRichText: true,
      pendingAttempt: invite,
    }),
  ).rejects.toMatchObject({ code: 'session_changed' })

  useStore.setState({ sessionId: 'active' })

  expect(
    cleanupSession(runtime, useStore.setState, get, {
      generation: 1,
      remote: false,
    }),
  ).toBe(false)

  expect(get().sessionId).toBe('active')
})

it('已有待连接访客身份时恢复主持会释放该租约，撤销失败仍清理本地', async () => {
  const pending = await get().prepareGuestSession(invite)

  get().markInviteAuthenticating()
  await get().resumeHosting({ ...invite, sessionId: 'host' })
  expect(leave()[0].memberLeaseId).toBe(pending.memberLeaseId)
  invoke.mockRejectedValueOnce(new Error('断开'))
  await get().stopSharing({ bestEffort: true })
  await vi.advanceTimersByTimeAsync(0)
  expect(get().phase).toBe('idle')

  expect(console.warn).toHaveBeenCalledWith(
    expect.stringContaining('best-effort'),
    expect.any(Error),
  )
})

it('待连接时远端结束，释放暂存身份并且忽略清理异常', async () => {
  const pending = await get().prepareGuestSession(invite)

  doc.disableCollaboration.mockImplementationOnce(() => {
    throw new Error('通道已关闭')
  })

  get().handleRemoteShareEnd()
  await vi.advanceTimersByTimeAsync(0)
  expect(leave()[0].memberLeaseId).toBe(pending.memberLeaseId)
  expect(get().phase).toBe('ended')

  expect(console.warn).toHaveBeenCalledWith(
    expect.stringContaining('cleanup failed'),
    expect.any(Error),
  )
})

it('访客离开网络失败时仍停止富文本并释放本地状态', async () => {
  await connectGuest()

  const access = get().commentAccess

  invoke.mockRejectedValueOnce(new Error('离线'))
  await get().stopSharing({ bestEffort: true })
  await vi.advanceTimersByTimeAsync(0)
  expect(leave()[0].memberLeaseId).toBe(access?.memberLeaseId)
  expect(rich.stop).toHaveBeenCalled()
  expect(get().sessionId).toBeNull()

  expect(console.warn).toHaveBeenCalledWith(
    expect.stringContaining('release guest membership'),
    expect.any(Error),
  )
})

it.each(['success', 'error'])(
  '离开请求返回 %s 前远端已结束，回执不覆盖结束提示',
  async (outcome) => {
    await connectGuest()

    const request = deferred<unknown>()

    invoke.mockReturnValueOnce(request.promise)

    const stop = get().stopSharing()

    get().handleRemoteShareEnd()

    if (outcome === 'success')
      request.resolve(
        ok({ sessionId: invite.sessionId, protocolVersion: 2, revoked: true }),
      )
    else request.reject(new Error('迟到失败'))

    await stop
    expect(get()).toMatchObject({ phase: 'ended', shareEndedByRemote: true })
  },
)

it('丢失必要协议数据时提示重新打开邀请，禁止向服务端发送不完整请求', async () => {
  useStore.setState({ sessionId: 'invite', resumeId: 'cv', role: 'host' })
  await expect(get().stopSharing()).rejects.toThrow('协议版本缺失')
  useStore.setState({ role: 'guest' })
  await expect(get().stopSharing()).rejects.toThrow('评论权限缺失')

  useStore.setState({
    commentAccess: {
      protocolVersion: 2,
      memberLeaseId: '',
      accessToken: '',
      expiresAt: '',
      sessionId: 'invite',
      resumeId: 'cv',
      versionId: 1,
      userId: 'u',
      role: 'editor',
    },
  })

  await expect(get().refreshCommentAccess()).rejects.toThrow('成员租约缺失')
  await expect(get().stopSharing()).rejects.toThrow('成员租约缺失')
  expect(invoke).not.toHaveBeenCalled()
})

it('协作只通过会话端口激活，连接失败仅释放刚建立的租约', async () => {
  const disableCollaboration = vi.fn()

  const whenReady = vi.fn(async () => {
    throw Error('连接中断')
  })

  const connection = connectDocumentSession({
    ...invite,
    role: 'host',
    getState: () => ({
      ...get(),
      commentProtocolVersion: 2,
      commentHostLeaseId: 'lease',
    }),
    setState: useStore.setState,
    isCurrentSession: () => true,
    getDocumentManager: () => ({
      enableCollaboration: async (sessionId, callbacks) => {
        expect(sessionId).toBe(invite.sessionId)

        expect(callbacks.authorization).toEqual({
          protocolVersion: 2,
          leaseId: 'lease',
        })

        return {
          activationId: 42,
          adapter: { whenReady, isReady: () => false, getPeers: () => [] },
        }
      },
      disableCollaboration,
      getDocumentUrl: () => null,
    }),
  })

  await expect(connection).rejects.toThrow('连接中断')
  expect(whenReady).toHaveBeenCalledOnce()
  expect(disableCollaboration).toHaveBeenCalledExactlyOnceWith(42)
})

it('共享前同步时同编号文档实例被替换，不能用旧会话继续注册', async () => {
  const replacement = { ...doc }

  form.syncToSupabase.mockImplementationOnce(async () => {
    form.docManager = replacement
  })

  try {
    await expect(get().startSharing(params)).rejects.toMatchObject({
      code: 'session_changed',
    })

    expect(doc.enableCollaboration).not.toHaveBeenCalled()

    expect(invoke).not.toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        body: expect.objectContaining({ op: 'register_collaboration_session' }),
      }),
    )
  } finally {
    form.docManager = doc
  }
})

it('房主富文本启动失败时释放本次激活并撤销租约', async () => {
  rich.start.mockRejectedValueOnce(new Error('启动失败'))
  await expect(get().startSharing(params)).rejects.toThrow('启动失败')
  expect(doc.disableCollaboration).toHaveBeenCalledExactlyOnceWith(7)
  expect(leave()[0].hostLeaseId).toBe('host-key')
})

it.each(['房主', '访客'])(
  '%s等待富文本初始化期间切换邀请，释放旧激活编号且不关闭新会话',
  async (role) => {
    const waiting = deferred<void>()

    rich.start.mockReturnValueOnce(waiting.promise)

    const first = role === '房主' ? get().startSharing(params) : connectGuest()

    await vi.waitFor(() => expect(rich.start).toHaveBeenCalledOnce())

    const next = await get().prepareGuestSession({
      ...invite,
      sessionId: 'next',
    })

    waiting.resolve()
    await expect(first).rejects.toMatchObject({ code: 'session_changed' })
    expect(doc.disableCollaboration).toHaveBeenCalledExactlyOnceWith(7)
    expect(get().sessionId).toBe('next')
    await get().abortPreparedGuestSession(next)
  },
)
