// @vitest-environment jsdom
import { deferred } from '../../../../../../tests/support/vitest/deferred'
import { currentRichTextSession } from '@/modules/resume/application/document/rich-text-session'
import { expect, it, vi } from 'vitest'
import {
  invoke,
  form,
  rich,
  adapter,
  params,
  invite,
  connectGuest,
  doc,
  get,
  callbacks,
  ok,
  leave,
} from './session-fixture'
import { toast } from 'sonner'
import { getStoredSessionRole } from '../storage'
import { getParticipantCount } from '../../../domain/session'

it('合并重复开启，保留首次发现的成员，多页只提示一次加入和最后一次离开', async () => {
  const start = get().startSharing(params)

  expect(get().startSharing(params)).toBe(start)
  await start

  const { sessionId, shareUrl, roomName } = get()

  expect(form.syncToSupabase).toHaveBeenCalledTimes(1)
  expect(roomName).toBe('resume-collab:cv:' + sessionId)
  expect(new URL(shareUrl!).searchParams.get('docUrl')).toBe('automerge:test')
  expect(getStoredSessionRole(sessionId!, 'cv', 'u')).toBe('host')
  expect(getParticipantCount(get().participants)).toBe(2)

  const cb = callbacks()

  expect(cb.authorization).toEqual({ protocolVersion: 2, leaseId: 'host-key' })

  expect(rich.start).toHaveBeenCalledWith(
    expect.objectContaining({ seed: true }),
  )

  vi.clearAllMocks()

  const metadata = { userId: 'b', userName: '冬至' }

  for (const peerId of ['me', 'one', 'two'])
    cb.onPeerJoin?.({ peerId, metadata })
  expect(getParticipantCount(get().participants)).toBe(3)
  expect(toast.success).toHaveBeenCalledTimes(1)

  for (const peerId of ['me', 'unknown', 'one']) cb.onPeerLeave?.({ peerId })
  expect(toast.info).not.toHaveBeenCalled()
  cb.onPeerLeave?.({ peerId: 'two' })
  expect(toast.info).toHaveBeenCalledWith('冬至 退出协作')
  cb.onControlMessage?.({ type: 'share-ended' })
  expect(get().isSharing).toBe(true)
  await Promise.all([get().stopSharing(), get().stopSharing()])

  expect(leave()).toEqual([
    expect.objectContaining({ hostLeaseId: 'host-key', sessionId }),
  ])

  expect(doc.broadcastCollaborationEvent).toHaveBeenCalledTimes(1)
  expect(getStoredSessionRole(sessionId!, 'cv', 'u')).toBeNull()
  cb.onPeerJoin?.({ peerId: 'late' })
  cb.onDisconnect?.()
  expect(get()).toMatchObject({ phase: 'idle', participants: {} })
})

it('保存失败重试沿用会话，已撤销的会话换号重开', async () => {
  form.syncError = '离线'

  const first = get().startSharing(params)
  const id = get().sessionId

  await expect(first).rejects.toThrow('保存简历失败')
  expect(invoke).not.toHaveBeenCalled()
  form.syncError = ''
  adapter.isReady.mockReturnValueOnce(false)
  await expect(get().startSharing(params)).rejects.toThrow('就绪前已断开')
  expect(doc.disableCollaboration).toHaveBeenCalledWith(7)
  expect(leave()[0].sessionId).toBe(id)
  await get().startSharing(params)
  expect(get().sessionId).not.toBe(id)
  callbacks().onDisconnect?.()
  expect(get().phase).toBe('error')
})

it('队列中换简历时忽略旧快照，只有当前文档注册租约', async () => {
  const first = get().startSharing(params)

  form.currentResumeId = 'next'

  const next = get().startSharing({ ...params, resumeId: 'next' })

  await expect(first).rejects.toMatchObject({ code: 'session_changed' })
  await next
  expect(get()).toMatchObject({ resumeId: 'next', phase: 'connected' })
  expect(invoke).toHaveBeenCalledTimes(1)
})

it('恢复主持时不覆盖远端内容，未确认撤销时允许重试，广播超时仍清理', async () => {
  get().markInviteAuthenticating()
  await get().resumeHosting(invite)
  expect(form.syncToSupabase).not.toHaveBeenCalled()

  expect(rich.start).toHaveBeenCalledWith(
    expect.objectContaining({ seed: false }),
  )

  invoke.mockResolvedValueOnce(
    ok({ sessionId: invite.sessionId, protocolVersion: 2, revoked: false }),
  )

  await expect(get().stopSharing()).rejects.toThrow('未确认')
  expect(get().phase).toBe('connected')
  expect(doc.broadcastCollaborationEvent).not.toHaveBeenCalled()
  doc.broadcastCollaborationEvent.mockReturnValueOnce(new Promise(() => {}))

  const stop = get().stopSharing()

  await vi.advanceTimersByTimeAsync(2000)
  await stop
  expect(get().phase).toBe('idle')
  expect(doc.disableCollaboration).toHaveBeenCalled()
})

it('阻止访客文档恢复为主持，也阻止本人的持久化文档用作访客副本', async () => {
  doc.canPersist.mockReturnValueOnce(false)
  await expect(get().resumeHosting(invite)).rejects.toThrow('不能恢复')

  const prepared = await get().prepareGuestSession(invite)

  get().markGuestSessionHydrating(prepared)

  await expect(
    get().connectPreparedGuestSession(prepared),
  ).rejects.toMatchObject({
    code: 'collaboration_document_not_hydrated',
  })

  await get().abortPreparedGuestSession(prepared)

  expect(doc.enableCollaboration).not.toHaveBeenCalled()

  expect(leave()[0].memberLeaseId).toBe(
    invoke.mock.calls[0][1].body.memberLeaseId,
  )
})

it('连接超时回滚注册，回滚失败保留可重试身份', async () => {
  adapter.whenReady.mockReturnValueOnce(new Promise(() => {}))

  invoke
    .mockResolvedValueOnce(ok({ hostLeaseId: 'h', protocolVersion: 2 }))
    .mockRejectedValueOnce(new Error('offline'))

  const task = get().startSharing(params)
  const id = get().sessionId
  const result = expect(task).rejects.toThrow('连接超时')

  await vi.advanceTimersByTimeAsync(12000)
  await result
  expect(get().phase).toBe('error')
  await get().startSharing(params)
  expect(get().sessionId).toBe(id)
})

it('鉴权前取消邀请不会锁住下次开启', async () => {
  get().markInviteAuthenticating()
  await get().stopSharing()
  expect(get().isConnecting).toBe(false)
  await expect(get().refreshCommentAccess()).rejects.toThrow('不处于')
})

it('续期使用同一个成员租约，短暂离线保留连接，撤权后停止轮询', async () => {
  await connectGuest()

  const { memberLeaseId } = get().commentAccess!

  expect(callbacks().authorization?.leaseId).toBe(memberLeaseId)
  await get().refreshCommentAccess()

  expect(invoke.mock.calls[1][1].body).toMatchObject({
    op: 'renew_collaboration_session',
    memberLeaseId,
  })

  invoke.mockRejectedValueOnce(new Error('离线'))
  await vi.advanceTimersByTimeAsync(30000)
  expect(get().phase).toBe('connected')

  invoke.mockResolvedValueOnce(
    ok({ protocolVersion: 2, memberLeaseId, accessToken: 'renewed' }),
  )

  document.dispatchEvent(new Event('visibilitychange'))
  document.dispatchEvent(new Event('visibilitychange'))
  await vi.advanceTimersByTimeAsync(0)
  expect(get().commentAccess?.accessToken).toBe('renewed')
  invoke.mockResolvedValueOnce({ data: { error: { code: 'unauthorized' } } })
  await vi.advanceTimersByTimeAsync(60000)
  expect(invoke).toHaveBeenCalledTimes(5)

  expect(get()).toMatchObject({
    phase: 'ended',
    shareEndedByRemote: true,
    commentAccess: null,
  })

  get().acknowledgeRemoteShareEnd()
  expect(get().shareEndedByRemote).toBe(false)
  expect(getStoredSessionRole('invite', 'cv', 'u')).toBeNull()
})

it.each(['disconnect', 'control'])(
  '访客通过 %s 接收远端结束，迟到续期不能恢复权限',
  async (kind) => {
    await connectGuest()

    const renewal = get().refreshCommentAccess()

    if (kind === 'control')
      callbacks().onControlMessage?.({ type: 'share-ended' })
    else callbacks().onDisconnect?.()

    await expect(renewal).rejects.toThrow('已切换')
    expect(get()).toMatchObject({ phase: 'ended', commentAccess: null })
  },
)

it.each([false, true])(
  '鉴权中离开用本次租约释放，迟到结果不恢复成员（快速离开 %s）',
  async (bestEffort) => {
    let complete!: () => void

    invoke.mockImplementationOnce(
      (_name, { body }) =>
        new Promise((resolve) => {
          complete = () =>
            resolve(
              ok({
                ...body,
                protocolVersion: 2,
                bootstrap: { documentData: 'cv' },
              }),
            )
        }),
    )

    const prepare = get().prepareGuestSession(invite)

    const stale = expect(prepare).rejects.toMatchObject({
      code: 'session_changed',
    })

    await get().stopSharing({ bestEffort })
    complete()
    await stale

    expect(leave().map((x) => x.memberLeaseId)).toEqual(
      Array(2).fill(invoke.mock.calls[0][1].body.memberLeaseId),
    )

    expect(get().sessionId).toBeNull()
  },
)

it('待连接的原租约在撤销未确认后仍可重试，不显示为已连接', async () => {
  const pending = await get().prepareGuestSession(invite)

  invoke.mockResolvedValueOnce(
    ok({ sessionId: invite.sessionId, protocolVersion: 2, revoked: false }),
  )

  await expect(get().stopSharing()).rejects.toThrow('未确认')

  expect(get()).toMatchObject({
    phase: 'error',
    isSharing: false,
    sessionId: invite.sessionId,
  })

  await get().stopSharing()

  expect(leave().map((x) => x.memberLeaseId)).toEqual([
    pending.memberLeaseId,
    pending.memberLeaseId,
  ])

  expect(get().phase).toBe('idle')
})

it('加入和释放先后断网，退出时仍使用最初的成员租约', async () => {
  invoke
    .mockRejectedValueOnce(Error('加入断网'))
    .mockRejectedValueOnce(Error('释放断网'))

  await expect(get().prepareGuestSession(invite)).rejects.toThrow('加入断网')
  expect(get().phase).toBe('error')
  await get().stopSharing()

  const membership = invoke.mock.calls[0][1].body.memberLeaseId

  expect(leave().map((x) => x.memberLeaseId)).toEqual([membership, membership])
  expect(get().phase).toBe('idle')
})

it('重新打开同一邀请时释放旧身份，过期快照不能接管新会话', async () => {
  const first = await get().prepareGuestSession(invite)
  const next = await get().prepareGuestSession(invite)

  expect(() => get().markGuestSessionHydrating(first)).toThrow('会话已切换')
  await expect(get().refreshCommentAccess()).rejects.toThrow('权限缺失')
  get().markGuestSessionHydrating(next)
  invoke.mockRejectedValueOnce(new Error('离线'))
  await expect(get().stopSharing()).rejects.toThrow('离线')
  await get().stopSharing()

  expect(leave().map((x) => x.memberLeaseId)).toEqual([
    first.memberLeaseId,
    next.memberLeaseId,
    next.memberLeaseId,
  ])
})

it('所有者误开邀请时不释放主持会话', async () => {
  invoke.mockResolvedValueOnce({ data: { error: { code: 'owner_must_host' } } })

  await expect(get().prepareGuestSession(invite)).rejects.toMatchObject({
    code: 'owner_must_host',
  })

  expect(leave()).toEqual([])
  expect(get().phase).toBe('error')
})

it('未取得协作正文前不公开邀请，恢复先取消旧写入再撤销租约', async () => {
  const starting = deferred<void>()

  rich.start.mockReturnValueOnce(starting.promise)

  const start = get().startSharing(params)

  await vi.advanceTimersByTimeAsync(0)
  expect(rich.start).toHaveBeenCalledOnce()
  expect(get().phase).toBe('connecting')
  expect(get().shareUrl).toBeFalsy()
  starting.resolve()
  await start
  expect(get().phase).toBe('connected')
  expect(currentRichTextSession('other')).toBeUndefined()
  vi.clearAllMocks()
  await currentRichTextSession('cv')!.end(true)
  expect(rich.flushMirror).not.toHaveBeenCalled()
  expect(rich.stop.mock.calls[0][0]).toEqual({ skipFlush: true })

  expect(rich.stop.mock.invocationCallOrder[0]).toBeLessThan(
    invoke.mock.invocationCallOrder[0],
  )

  expect(currentRichTextSession('cv')).toBeUndefined()
})

it('外部修改要先同步在编正文，未落库时留在原会话并中止覆盖', async () => {
  await get().startSharing(params)
  vi.clearAllMocks()
  form.syncError = '未保存'

  await expect(currentRichTextSession('cv')!.end(false)).rejects.toThrow(
    '尚未保存',
  )

  expect(rich.flushMirror).toHaveBeenCalledOnce()
  expect(form.syncToSupabase).toHaveBeenCalledOnce()
  expect(rich.stop).not.toHaveBeenCalled()
  expect(get().phase).toBe('connected')
  form.syncError = ''
  await currentRichTextSession('cv')!.end(false)
  expect(get().phase).toBe('idle')
})
