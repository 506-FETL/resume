import { expect, it, vi } from 'vitest'
import type { AiUserReference } from '../../../contracts/types'
import { message, source } from '../../agent/__SPEC__/messages'
import { prepareQuestion } from '../question'
import { rewriteHistory } from '../rewrite'

const ref: AiUserReference = {
  type: 'reference',
  kind: 'experience',
  id: source.sourceId,
  versionId: source.versionId,
  label: source.name,
}

function setup() {
  const turn = prepareQuestion('原问题', [ref], [], null)
  const user = { ...message('first', turn.userParts, 'user'), revision: 1 }

  const answer = {
    ...message('reply', [{ type: 'text', text: '旧回答' }]),
    replyTo: user.id,
    revision: 3,
  }

  const input = {
    rewrite: { boundary: answer, expected: [{ id: answer.id, revision: 3 }] },
    turn: prepareQuestion('', [], [], null),
    messages: [answer],
    hasMore: true,
    ownerId: user.userId,
    conversationId: user.conversationId,
    targetResumeId: null,
    submissionId: 'replacement',
    signal: new AbortController().signal,
    current: vi.fn(() => true),
  }

  type Ports = Parameters<typeof rewriteHistory>[1]

  const ports = {
    read: vi
      .fn<Ports['read']>()
      .mockResolvedValue({ messages: [user], hasMore: false }),
    checkSources: vi.fn<Ports['checkSources']>().mockResolvedValue(undefined),
    replace: vi
      .fn<Ports['replace']>()
      .mockResolvedValue({ ...user, id: input.submissionId, revision: 0 }),
  }

  return { input, ports, answer, user }
}

it('分页边界补读原问题，以原先选用的资料版本核对并提交，不把当前最新版替入历史', async () => {
  const { input, ports, user, answer } = setup()
  const result = await rewriteHistory(input, ports)

  expect(ports.checkSources).toHaveBeenCalledExactlyOnceWith(
    [ref],
    'thread',
    input.signal,
  )

  expect(ports.replace).toHaveBeenCalledExactlyOnceWith(
    'thread',
    {
      id: input.submissionId,
      role: 'user',
      parts: user.parts,
      branch: [
        { id: user.id, revision: 1 },
        { id: answer.id, revision: 3 },
      ],
    },
    expect.any(Function),
  )

  expect(result?.messages.map((m) => m.id)).toEqual([input.submissionId])
  expect(result?.hasMore).toBe(false)
})

it('预检失败或等待预检时切换账号不会发出替换请求', async () => {
  const { input, ports } = setup()

  ports.checkSources.mockRejectedValueOnce(new Error('资料已不可用'))
  await expect(rewriteHistory(input, ports)).rejects.toThrow('资料已不可用')

  ports.checkSources.mockImplementationOnce(async () => {
    input.current.mockReturnValue(false)
  })

  await expect(rewriteHistory(input, ports)).resolves.toBeNull()
  expect(ports.replace).not.toHaveBeenCalled()
})

it('预检通过后事务仍可拒绝过期资料，保留已显示的回答和原分支依据', async () => {
  const { input, ports } = setup()

  const before = structuredClone({
    messages: input.messages,
    rewrite: input.rewrite,
  })

  ports.replace.mockRejectedValueOnce(new Error('资料版本已不可用'))
  await expect(rewriteHistory(input, ports)).rejects.toThrow('资料版本已不可用')
  expect(ports.replace).toHaveBeenCalledOnce()
  expect(input.messages).toEqual(before.messages)
  expect(input.rewrite).toEqual(before.rewrite)
})
