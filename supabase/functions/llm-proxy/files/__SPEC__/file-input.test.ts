import { strict as assert } from 'node:assert'
import { prepareFileMessages } from '../file-input.ts'

function request(state: 'ready' | 'waiting') {
  const tables: string[] = []
  let claims = 0

  const rows: Record<string, unknown> = {
    ai_messages: {
      parts: [
        {
          type: 'reference',
          kind: 'experience',
          id: 'source',
          versionId: 'version',
        },
      ],
    },
    experience_sources: [{ id: 'source' }],
    experience_source_versions: [
      {
        source_id: 'source',
        id: 'version',
        file_name: '示例.pdf',
        file_size: 300,
        object_key: 'path',
      },
    ],
  }

  const admin = {
    from(table: string) {
      tables.push(table)

      const chain = () => query

      const query = {
        select: chain,
        eq: chain,
        in: chain,
        order: chain,
        limit: chain,
        abortSignal: chain,
        maybeSingle: chain,
        data: rows[table],
      }

      return query
    },
    rpc() {
      claims++

      return {
        data: { state: claims === 1 ? state : 'ready', fileId: 'cached' },
      }
    },
  }

  const prepare = () =>
    prepareFileMessages({
      admin: admin as unknown as Parameters<
        typeof prepareFileMessages
      >[0]['admin'],
      owner: 'owner',
      files: {
        conversationId: 'conversation',
        sources: [{ sourceId: 'source', versionId: 'version' }],
      },
      messages: [{ role: 'user', content: '问题' }],
      lastUser: 0,
      apiKey: 'unused',
      signal: new AbortController().signal,
    })

  return { prepare, tables, claims: () => claims }
}

Deno.test('命中模型文件缓存只核对一次会话和资料权限', async () => {
  const { prepare, tables } = request('ready')
  const messages = await prepare()

  assert.deepEqual((messages[0].content as unknown[]).at(-1), {
    type: 'file',
    file_id: 'cached',
  })

  assert.equal(tables.length, 3)
})

Deno.test('其他请求正在上传时提示重试，不在函数内持续轮询', async () => {
  const { prepare, claims } = request('waiting')

  await assert.rejects(prepare(), /正在准备/)
  assert.equal(claims(), 1)
})
