// @vitest-environment jsdom
import { act, renderHook, waitFor, cleanup } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import assistant from '@/modules/assistant/store'
import user, { type SupabaseUser } from '@/modules/identity/store'
import { deferred } from '../../../../../../tests/support/vitest/deferred'
import { useComposerUploads } from '../use-composer-uploads'

const io = vi.hoisted(() => ({
  upload: vi.fn(),
  create: vi.fn(),
  invalidate: vi.fn(),
}))

vi.mock('@/modules/experience/flows/upload/persist', () => ({
  persistExperienceUpload: io.upload,
}))

vi.mock('@/modules/assistant/application/conversations-service', () => ({
  createConversation: io.create,
}))

vi.mock('@/modules/experience/store', () => ({
  useExperienceSourcesStore: { getState: () => io },
}))

const file = new File(['abc'], '条目.txt')
const result = { source: { id: 's', name: '文字' }, versionId: 'v' }

beforeEach(() => {
  user.getState().setCurrentUser({ id: 'owner' } as SupabaseUser)
  vi.resetAllMocks()
})

afterEach(() => {
  cleanup()
  assistant.setState(assistant.getInitialState(), true)
  user.getState().setCurrentUser(null)
  sessionStorage.clear()
})

it('切走会话立即停止上传，已开始的请求返回也不再绑定到任何草稿', async () => {
  assistant.getState().setConversationView('a')

  const pending = deferred<typeof result>()

  io.upload.mockReturnValueOnce(pending.promise)

  const { result: view } = renderHook(useComposerUploads)

  act(() => view.current.addFiles([file]))
  await waitFor(() => expect(io.upload).toHaveBeenCalledOnce())
  act(() => assistant.setState({ pendingConversationId: 'b' }))
  expect(io.upload.mock.calls[0][0].signal.aborted).toBe(true)
  act(() => assistant.getState().setConversationView('b'))
  await act(async () => pending.resolve(result))
  expect(view.current.tasks).toHaveLength(0)
  expect(assistant.getState().composerReferences).toEqual([])
  act(() => assistant.getState().setConversationView('a'))
  expect(assistant.getState().composerReferences).toEqual([])
})

it('空白会话多个文件共用一次创建，失败后按文件原编号重试', async () => {
  io.create.mockImplementation(async (_title, options) => ({
    id: options.id,
    title: '新对话',
    userId: 'owner',
  }))

  io.upload.mockRejectedValueOnce(Error('上传失败')).mockResolvedValue(result)

  const { result: view } = renderHook(useComposerUploads)

  act(() => view.current.addFiles([file, file]))
  await waitFor(() => expect(view.current.tasks[0]?.status).toBe('error'))
  expect(io.create).toHaveBeenCalledOnce()

  expect(assistant.getState().activeConversationId).toBe(
    io.create.mock.calls[0][1].id,
  )

  await act(() => view.current.retry(view.current.tasks[0]))
  await waitFor(() => expect(view.current.tasks).toHaveLength(0))

  expect(io.upload.mock.calls[2][0].operationId).toEqual(
    io.upload.mock.calls[0][0].operationId,
  )

  expect(assistant.getState().composerReferences).toHaveLength(1)
})
