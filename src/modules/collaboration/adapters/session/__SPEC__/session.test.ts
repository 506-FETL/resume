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
import { getParticipantCount } from '../../../domain/session'

it('合并重复开启，保留首次发现的成员，多页只提示一次加入和最后一次离开', async () => {
  const start = get().startSharing(params)

  await Promise.all([start, get().startSharing(params)])

  const { sessionId, shareUrl } = get()

  expect(form.syncToSupabase).toHaveBeenCalledTimes(1)
  expect(new URL(shareUrl!).searchParams.get('collabSession')).toBe(sessionId)
  expect(new URL(shareUrl!).searchParams.get('docUrl')).toBe('automerge:test')
  expect(get().role).toBe('host')
  expect(getParticipantCount(get().participants)).toBe(2)

  const cb = callbacks()

  expect(cb.presenceMetadata).toMatchObject({
    role: 'host',
    userId: params.userId,
  })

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
  await Promise.all([get().stopSharing(), get().stopSharing()])

  expect(leave()).toEqual([
    { op: 'leave_collaboration_session', resumeId: params.resumeId, sessionId },
  ])

  expect(invoke).toHaveBeenCalledTimes(1)
  expect(get().role).toBeNull()
  cb.onPeerJoin?.({ peerId: 'late' })
  cb.onDisconnect?.()
  expect(get()).toMatchObject({ phase: 'idle', participants: {} })
})

it('保存和连接失败后均使用新会话重试', async () => {
  form.syncError = '离线'

  const first = get().startSharing(params)
  const id = get().sessionId

  await expect(first).rejects.toThrow('保存简历失败')
  expect(invoke).not.toHaveBeenCalled()
  form.syncError = ''
  adapter.isReady.mockReturnValueOnce(false)
  await expect(get().startSharing(params)).rejects.toThrow('就绪前已断开')

  expect(doc.disableCollaboration).toHaveBeenCalledWith(
    expect.objectContaining({ presenceMetadata: expect.any(Object) }),
  )

  expect(leave()[0].sessionId).not.toBe(id)
  await get().startSharing(params)
  expect(get().sessionId).not.toBe(id)
  callbacks().onDisconnect?.()
  expect(get().phase).toBe('error')
})

it('切换简历后直接开启新会话，旧授权请求不排队', async () => {
  const saving = deferred<void>()

  form.syncToSupabase.mockReturnValueOnce(saving.promise)

  const first = get().startSharing(params)

  await vi.waitFor(() => expect(form.syncToSupabase).toHaveBeenCalledOnce())
  await get().stopSharing({ bestEffort: true })
  form.currentResumeId = 'next'

  const next = get().startSharing({ ...params, resumeId: 'next' })

  await next
  saving.resolve()
  await expect(first).rejects.toMatchObject({ code: 'session_changed' })
  expect(get()).toMatchObject({ resumeId: 'next', phase: 'connected' })
  expect(invoke).toHaveBeenCalledTimes(1)
})

it('恢复主持不覆盖远端内容，确认撤销后直接清理', async () => {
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
  await get().stopSharing()
  expect(get().phase).toBe('idle')
  expect(doc.disableCollaboration).toHaveBeenCalled()
})

it('阻止访客文档恢复为主持，也阻止本人的持久化文档用作访客副本', async () => {
  doc.canPersist.mockReturnValueOnce(false)
  await expect(get().resumeHosting(invite)).rejects.toThrow('不能恢复')

  await expect(get().joinSession(invite, async () => {})).rejects.toMatchObject(
    {
      code: 'collaboration_document_not_hydrated',
    },
  )

  expect(doc.enableCollaboration).not.toHaveBeenCalled()

  expect(leave()[0].memberLeaseId).toBe(
    invoke.mock.calls[0][1].body.memberLeaseId,
  )
})

it('连接超时清理失败后重新开启新会话', async () => {
  adapter.whenReady.mockReturnValueOnce(new Promise(() => {}))

  invoke
    .mockResolvedValueOnce(
      ok({ expiresAt: new Date(Date.now() + 3600000).toISOString() }),
    )
    .mockRejectedValueOnce(new Error('offline'))

  const task = get().startSharing(params)
  const id = get().sessionId
  const result = expect(task).rejects.toThrow('连接超时')

  await vi.advanceTimersByTimeAsync(12000)
  await result
  expect(get().phase).toBe('error')
  await get().startSharing(params)
  expect(get().sessionId).not.toBe(id)
})

it('房主在另一页恢复或关闭协作，当前页停止发送，保留自己的编辑页', async () => {
  await get().resumeHosting(invite)
  callbacks().onControlMessage?.({ type: 'share-ended' })
  expect(get()).toMatchObject({ phase: 'idle', shareEndedByRemote: false })
  expect(doc.disableCollaboration).toHaveBeenCalledOnce()
  expect(leave()).toEqual([])
})

it('编辑和评论共用成员身份，停留和切回页面都不额外请求续期', async () => {
  await connectGuest()

  expect(callbacks().presenceMetadata?.userId).toBe(invite.userId)

  document.dispatchEvent(new Event('visibilitychange'))
  await vi.advanceTimersByTimeAsync(60_000)
  expect(invoke).toHaveBeenCalledOnce()
  expect(get().phase).toBe('connected')
})

it.each(['disconnect', 'control'])(
  '访客通过 %s 接收远端结束后释放评论权限',
  async (kind) => {
    await connectGuest()

    if (kind === 'control')
      callbacks().onControlMessage?.({ type: 'share-ended' })
    else callbacks().onDisconnect?.()

    expect(get()).toMatchObject({ phase: 'idle', commentAccess: null })
    get().acknowledgeRemoteShareEnd()
    expect(get().shareEndedByRemote).toBe(false)
    expect(get().role).toBeNull()
  },
)

it.each([false, true])(
  '鉴权中离开无需提前注销，迟到结果不恢复成员（快速离开 %s）',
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

    const prepare = get().joinSession(invite, async () => {})

    const stale = expect(prepare).rejects.toMatchObject({
      code: 'session_changed',
    })

    await get().stopSharing({ bestEffort })
    expect(leave()).toEqual([])
    complete()
    await stale

    expect(leave().map((x) => x.memberLeaseId)).toEqual([
      invoke.mock.calls[0][1].body.memberLeaseId,
    ])

    expect(get().sessionId).toBeNull()
  },
)

it('访客退出不等待服务端撤销，断网也要清理本地状态', async () => {
  await connectGuest()

  const access = get().commentAccess

  invoke.mockReturnValueOnce(new Promise(() => {}))
  await get().stopSharing()
  expect(leave()[0].memberLeaseId).toBe(access?.memberLeaseId)
  expect(get().phase).toBe('idle')
  expect(get().commentAccess).toBeNull()
})

it('会话过期后本地关闭，不再广播正文', async () => {
  await connectGuest()
  await vi.advanceTimersByTimeAsync(8 * 3600000)
  expect(get().isSharing).toBe(false)
  expect(doc.disableCollaboration).toHaveBeenCalled()
  expect(get().commentAccess).toBeNull()
})

it('载入快照失败自动释放该成员，不能接入正文', async () => {
  await expect(
    get().joinSession(invite, async () => {
      throw Error('快照错误')
    }),
  ).rejects.toThrow('快照错误')

  expect(doc.enableCollaboration).not.toHaveBeenCalled()

  expect(leave()[0].memberLeaseId).toBe(
    invoke.mock.calls[0][1].body.memberLeaseId,
  )
})

it('加入失败后无需注销尚未确认的成员', async () => {
  invoke.mockRejectedValueOnce(Error('加入断网'))

  await expect(get().joinSession(invite, async () => {})).rejects.toThrow(
    '加入断网',
  )

  expect(get().phase).toBe('error')
  await get().stopSharing()
  expect(leave()).toEqual([])
  expect(get().phase).toBe('idle')
})

it('重新打开同一邀请时释放旧身份，过期快照不能接管新会话', async () => {
  doc.canPersist.mockReturnValue(false)

  const ready = deferred<void>()
  const first = get().joinSession(invite, async () => ready.promise)

  await vi.waitFor(() => expect(get().commentAccess).toBeTruthy())

  const member = get().commentAccess!.memberLeaseId

  await connectGuest()
  ready.resolve()
  await expect(first).rejects.toMatchObject({ code: 'session_changed' })
  expect(get().commentAccess?.memberLeaseId).not.toBe(member)
  expect(leave().map((x) => x.memberLeaseId)).toEqual([member])
})

it('所有者误开邀请时不释放主持会话', async () => {
  invoke.mockResolvedValueOnce({ data: { error: { code: 'owner_must_host' } } })

  await expect(get().joinSession(invite, async () => {})).rejects.toMatchObject(
    {
      code: 'owner_must_host',
    },
  )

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
