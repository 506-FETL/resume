import { expect, it, vi } from 'vitest'
import { createResumePreviewStore } from '../preview-cache-state'
import { resumePreviewKey, type RenderResumePreview } from '../preview-types'

function request(resumeId: string, thumbnail = true) {
  return { resumeId, accountId: null, updatedAt: '2026-12-17', thumbnail }
}

function paper(id: string) {
  return { html: id, width: 210, height: 297 }
}

it('可见卡片依次排版，离屏的排队项跳过，放大优先且复用同版正文', async () => {
  let finish!: () => void

  const first = new Promise<void>((resolve) => {
    finish = resolve
  })

  const render = vi.fn(async (thumbnail: boolean) => {
    if (thumbnail) await first

    return paper('first')
  })

  const prepare = vi.fn(async () => render)
  const state = createResumePreviewStore(prepare).getState
  const release = state().acquire(request('first'))
  const skip = state().acquire(request('skip'))

  state().acquire(request('last'))
  state().acquire(request('first', false))
  skip()
  release()
  expect(prepare).toHaveBeenCalledOnce()
  expect(state().entries[resumePreviewKey(request('skip'))]).toBeUndefined()
  finish()
  await vi.waitFor(() => expect(render).toHaveBeenCalledTimes(3))
  expect(prepare.mock.calls).toHaveLength(2)
  expect(render.mock.calls.map(([thumb]) => thumb)).toEqual([true, false, true])
})

it('放大失败可以重试，缩略图仍可用，更新内容后重新加载', async () => {
  const render = vi.fn<RenderResumePreview>().mockResolvedValue(paper('r'))
  const prepare = vi.fn(async () => render)
  const state = createResumePreviewStore(prepare).getState
  const thumb = request('r')
  const full = request('r', false)
  const key = resumePreviewKey(full)

  state().acquire(thumb)

  await vi.waitFor(() =>
    expect(state().entries[resumePreviewKey(thumb)].status).toBe('ready'),
  )

  render.mockRejectedValueOnce(Error('排版失败'))
  state().acquire(full)
  await vi.waitFor(() => expect(state().entries[key].status).toBe('error'))
  expect(state().entries[resumePreviewKey(thumb)].status).toBe('ready')
  state().retry(key)
  await vi.waitFor(() => expect(state().entries[key].status).toBe('ready'))
  expect(render).toHaveBeenLastCalledWith(false, expect.any(AbortSignal), true)
  expect(prepare).toHaveBeenCalledOnce()
  state().acquire({ ...thumb, updatedAt: '2026-12-18' })
  expect(prepare).toHaveBeenCalledTimes(2)
})

it('保留最近使用的 20 张纸页，正在显示的纸页不淘汰', async () => {
  const state = createResumePreviewStore(
    async ({ resumeId }) =>
      async () =>
        paper(resumeId),
  ).getState

  const releases = Array.from({ length: 20 }, (_, i) =>
    state().acquire(request(String(i))),
  )

  await vi.waitFor(() =>
    expect(state().entries[resumePreviewKey(request('19'))].status).toBe(
      'ready',
    ),
  )

  for (const release of releases.slice(1)) release()
  state().acquire(request('1'))()
  state().acquire(request('20'))

  await vi.waitFor(() =>
    expect(state().entries[resumePreviewKey(request('20'))].status).toBe(
      'ready',
    ),
  )

  expect(Object.keys(state().entries)).toHaveLength(20)
  expect(state().entries[resumePreviewKey(request('2'))]).toBeUndefined()
  expect(state().entries[resumePreviewKey(request('0'))].status).toBe('ready')
})
