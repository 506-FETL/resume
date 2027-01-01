import { strict as assert } from 'node:assert'
import type { AdminClient } from '../../types.ts'
import { loadShareCommentView } from '../share-privacy.ts'
import { presentBootstrap } from '../../transport/presentation.ts'

Deno.test(
  '普通分享从首次响应直接取得可见节点摘要，不再请求全文，剔除失联引用',
  async () => {
    const policy = {
      purpose: 'review' as const,
      show_phone: true,
      show_email: true,
      allow_comments: true,
    }

    const view = await loadShareCommentView(
      {} as AdminClient,
      's',
      'bootstrap_scope',
      {},
      policy,
      { nodes: [] },
    )

    const result = view!.project({
      scope: { anchor_document: { nodes: [] } },
      threadReadStates: [],
      profiles: [],
      version: {},
      threads: [
        {
          id: 't',
          anchor_status: 'detached',
          anchor: { exactQuote: '已隐藏的经历' },
        },
      ],
    })

    const projected = presentBootstrap(result, { topic: 'topic' })

    assert.deepEqual(projected.threads, [])
    assert.ok(!('anchor_document' in projected.scope))
  },
)

Deno.test('首次读取使用作者和标记已解决的用户资料，返回页面字段', () => {
  const result = presentBootstrap(
    {
      scope: { anchor_document: { nodes: [{ nodeKey: 'k', text: '正文' }] } },
      version: {},
      threads: [
        {
          comments: [{ author_kind: 'user', author_user_id: 'a' }],
          resolved_at: 'time',
          resolved_by_kind: 'user',
          resolved_by_id: 'b',
        },
      ],
      profiles: [
        { id: 'a', full_name: '作者' },
        { id: 'b', full_name: '解决人' },
      ],
    },
    { topic: 'topic' },
  )

  assert.equal(result.threads[0].comments[0].author.displayName, '作者')
  assert.equal(result.threads[0].resolvedBy?.displayName, '解决人')
  assert.deepEqual(result.scope.nodeOrder, ['k'])
  assert.ok(!JSON.stringify(result).includes('正文'))
})
