import { strict as assert } from 'node:assert'
import type { AdminClient } from '../../types.ts'
import { loadThreads } from '../../threads/queries.ts'
import { loadShareCommentView } from '../share-privacy.ts'

Deno.test(
  '普通分享一次读取设置和可见正文，首次加载和增量都不带失联引用',
  async () => {
    const policy = {
      purpose: 'review',
      show_phone: true,
      show_email: true,
      allow_comments: true,
      version: { scopes: [{ anchor_document: { nodes: [] } }] },
    }

    const query = {
      select: (fields: string) => {
        assert.match(fields, /anchor_document/)

        return query
      },
      eq: () => query,
      is: () => query,
      maybeSingle: () => ({ data: policy, error: null }),
    }

    const admin = {
      from(table: string) {
        assert.equal(table, 'resume_shares')

        return query
      },
    } as unknown as AdminClient

    const access = { scopeId: 's', shareId: 'l', releaseId: 'r', versionId: 1 }

    const thread = {
      id: 't',
      anchor_status: 'detached',
      anchor: { exactQuote: '已隐藏的经历', prefix: '上文', suffix: '下文' },
    }

    for (const op of [
      'bootstrap_scope',
      'list_threads',
      'list_events',
    ] as const) {
      const view = await loadShareCommentView(admin, access, op, {})

      const result = view?.project({
        threads: [thread],
        thread,
        events: [{ event_seq: 7, type: 'anchor_detached', thread_id: 't' }],
        throughEventSeq: 9,
      })

      assert.deepEqual(result?.threads, [])
      assert.equal(result?.thread, null)

      assert.deepEqual(result?.events, [
        { event_seq: 7, type: 'thread_deleted', thread_id: 't' },
      ])

      assert.equal(result?.throughEventSeq, 9)
    }
  },
)

Deno.test('增量加载时连同发言人一起取标记已解决的用户资料', async () => {
  const threads = [
    {
      comments: [{ author_user_id: 'a' }],
      resolved_by_kind: 'user',
      resolved_by_id: 'b',
    },
    { comments: [], resolved_by_kind: 'anonymous', resolved_by_id: 'c' },
  ]

  const query = {
    select: () => query,
    eq: () => query,
    is: () => query,
    order: () => ({ data: threads }),
    in: (_field: string, ids: string[]) => {
      assert.deepEqual(new Set(ids), new Set(['a', 'b']))

      return { data: ids.map((id) => ({ id })) }
    },
  }

  const admin = { from: () => query } as unknown as AdminClient
  const { profiles } = await loadThreads(admin, 's')

  assert.equal(profiles.length, 2)
})
