import { expect, test, vi } from 'vitest'
import { bindConversationRemoval } from '../delete-conversation'

test('删除会话与材料由同一命令完成，未登录或未确认删除不丢弃会话摘要', async () => {
  const removeWithSources = vi
    .fn()
    .mockRejectedValueOnce(Error('failed'))
    .mockResolvedValueOnce(undefined)

  const invalidate = vi.fn()

  const remove = bindConversationRemoval({
    readOwner: vi
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValue({ id: 'a' }),
    removeWithSources,
    invalidate,
  })

  await expect(remove('c')).rejects.toThrow('未登录')
  expect(removeWithSources).not.toHaveBeenCalled()
  await expect(remove('c')).rejects.toThrow('failed')
  expect(invalidate).not.toHaveBeenCalled()
  await remove('c')
  expect(invalidate).toHaveBeenCalledExactlyOnceWith('a', 'c')
})
