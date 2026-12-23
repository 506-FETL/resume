import { expect, it, vi } from 'vitest'
import type { AiUserReference } from '../../../contracts/types'
import { source, relation } from '../../agent/__SPEC__/messages'
import { createRunSources } from '../sources'

const reference: AiUserReference = {
  type: 'reference',
  kind: 'experience',
  id: source.sourceId,
  versionId: source.versionId,
  label: source.name,
}

const info = {
  id: source.sourceId,
  status: 'ready' as const,
  name: source.name,
  currentVersionId: 'latest',
  updatedAt: '2026-12-22',
}

const signal = new AbortController().signal

function setup() {
  type Ports = Parameters<typeof createRunSources>[0]

  const ports = {
    metadata: vi.fn<Ports['metadata']>().mockResolvedValue({ items: [info] }),
    link: vi.fn<Ports['link']>().mockResolvedValue([]),
  }

  return { ...ports, ...createRunSources(ports), onLinked: vi.fn() }
}

it('历史摘要与发送复用资料版本检查，显式选择只绑定发送时指定的版本', async () => {
  const session = setup()

  const sources = await session.prepareRunSources(
    [{ ...relation, expectedRelationVersionId: 'old' }],
    [reference],
    'thread',
    signal,
    session.onLinked,
  )

  expect(sources).toEqual([
    { ...relation, currentVersionId: 'latest', updatedAt: info.updatedAt },
  ])

  expect(session.link).toHaveBeenCalledWith({
    target: 'conversation',
    targetId: 'thread',
    changes: [
      {
        sourceId: source.sourceId,
        versionId: source.versionId,
        expectedVersionId: 'old',
      },
    ],
    signal,
  })

  expect(session.onLinked).toHaveBeenCalledOnce()
})

it('附件属于其他对话时不能写入关联；普通历史资料不可用时不扩大范围', async () => {
  const session = setup()

  session.metadata.mockResolvedValue({
    items: [{ ...info, conversationId: 'other' }],
  })

  await expect(
    session.prepareRunSources(
      [{ ...relation, expectedRelationVersionId: 'old' }],
      [reference],
      'thread',
      signal,
      session.onLinked,
    ),
  ).rejects.toThrow('其他对话')

  expect(
    await session.prepareRunSources(
      [{ ...relation, expectedRelationVersionId: 'old' }],
      [],
      'thread',
      signal,
      session.onLinked,
    ),
  ).toEqual([])

  expect(session.link).not.toHaveBeenCalled()
  expect(session.onLinked).not.toHaveBeenCalled()
})

it('读资料时停止本轮不会继续写入', async () => {
  const session = setup()
  const controller = new AbortController()

  session.metadata.mockImplementationOnce(async () => {
    controller.abort()

    return { items: [info] }
  })

  await expect(
    session.prepareRunSources(
      [{ ...relation, expectedRelationVersionId: 'old' }],
      [reference],
      'thread',
      controller.signal,
      session.onLinked,
    ),
  ).rejects.toMatchObject({ name: 'AbortError' })

  expect(session.link).not.toHaveBeenCalled()
})

it('替换前只读显式引用，生成前重新检查已被删除的资料，不写关联', async () => {
  const session = setup()

  await session.checkRewriteSources([reference], 'thread', signal)

  expect(session.metadata).toHaveBeenCalledExactlyOnceWith(
    [source.sourceId],
    signal,
  )

  expect(session.link).not.toHaveBeenCalled()

  session.metadata.mockResolvedValue({ items: [] })

  await expect(
    session.prepareRunSources(
      [{ ...relation, expectedRelationVersionId: null }],
      [reference],
      'thread',
      signal,
      session.onLinked,
    ),
  ).rejects.toThrow('资料已不可用')

  expect(session.metadata).toHaveBeenCalledTimes(2)
  expect(session.link).not.toHaveBeenCalled()
  expect(session.onLinked).not.toHaveBeenCalled()

  await expect(
    session.checkRewriteSources([reference], 'thread', signal),
  ).rejects.toThrow('资料已不可用')
})
