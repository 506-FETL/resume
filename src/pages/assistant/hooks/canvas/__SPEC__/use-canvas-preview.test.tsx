// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react'
import { onlineManager } from '@tanstack/react-query'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { workspaceQueryClient } from '@/lib/data/query-client'
import QueryProvider from '@/lib/data/query-provider'
import user, { type SupabaseUser } from '@/modules/identity/store'
import assistant from '@/modules/assistant/store'
import { ResumeNotFoundError } from '@/modules/resume/contracts/identity'
import { deferred } from '../../../../../../tests/support/vitest/deferred'
import { readCanvasResume, type CanvasResume } from '../canvas-resume'
import { invalidateCanvasSnapshot } from '../canvas-resources'
import { useCanvasPreview } from '../use-canvas-preview'

vi.mock('../canvas-resume', () => ({ readCanvasResume: vi.fn() }))

const read = vi.mocked(readCanvasResume)

const resume = {
  id: 'selected',
  name: '项目经理',
  updatedAt: 'version-1',
  snapshot: {},
} as CanvasResume

beforeEach(() => {
  user.getState().setCurrentUser({ id: 'owner' } as SupabaseUser)

  assistant.setState({
    pendingConversationId: null,
    canvasActiveTab: 'resume',
    canvasMobileOpen: false,
    layoutMode: 'drawer',
    explicitPreviewResumeId: resume.id,
  })
})

afterEach(() => {
  onlineManager.setOnline(true)
  user.getState().setCurrentUser(null)
  assistant.setState(assistant.getInitialState(), true)
  workspaceQueryClient.clear()
  vi.clearAllMocks()
})

it('断网时仍能打开指定的本地简历', async () => {
  onlineManager.setOnline(false)

  const local = { ...resume, id: 'local-preview' }

  assistant.setState({
    canvasMobileOpen: true,
    explicitPreviewResumeId: local.id,
  })

  read.mockResolvedValueOnce(local)

  const view = renderHook(useCanvasPreview, { wrapper: QueryProvider })

  expect(read).toHaveBeenCalledWith('owner', local.id, undefined)
  await waitFor(() => expect(view.result.current.resume).toEqual(local))
})

it('手机画布展开时读取一次，写后刷新失败仍保留可见正文', async () => {
  const pending = deferred<CanvasResume>()

  read.mockReturnValueOnce(pending.promise)

  const view = renderHook(useCanvasPreview, { wrapper: QueryProvider })

  expect(read).not.toHaveBeenCalled()
  act(() => assistant.setState({ canvasMobileOpen: true }))

  const second = renderHook(useCanvasPreview, { wrapper: QueryProvider })

  expect(read).toHaveBeenCalledTimes(1)

  pending.resolve(resume)
  await waitFor(() => expect(view.result.current.resume).toEqual(resume))
  expect(second.result.current.resume).toEqual(resume)
  expect(assistant.getState().previewResumeId).toBe(resume.id)

  read.mockRejectedValueOnce(Error('加载失败'))
  act(() => invalidateCanvasSnapshot())
  await waitFor(() => expect(view.result.current.refreshFailed).toBe(true))
  expect(read).toHaveBeenLastCalledWith('owner', resume.id, resume)
  expect(view.result.current.resume).toEqual(resume)
})

it('用户指定的简历已被删除时不展示其他简历或旧缓存', async () => {
  assistant.setState({ canvasMobileOpen: true })
  read.mockResolvedValueOnce(resume)

  const view = renderHook(useCanvasPreview, { wrapper: QueryProvider })

  await waitFor(() => expect(view.result.current.status).toBe('idle'))
  read.mockRejectedValueOnce(new ResumeNotFoundError())
  act(() => invalidateCanvasSnapshot())
  await waitFor(() => expect(view.result.current.status).toBe('error'))
  expect(view.result.current.resume).toBeUndefined()
  expect(read).toHaveBeenCalledTimes(2)
})
