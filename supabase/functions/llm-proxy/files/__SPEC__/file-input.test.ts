import { strict as assert } from 'node:assert'
import { prepareFileMessages } from '../file-input.ts'

function request(conversation?: string) {
  const tables: string[] = []

  const rows: Record<string, unknown> = {
    experience_sources: [{ id: 'source', conversation_id: conversation }],
    experience_model_files: { file_id: 'cached' },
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
        gt: chain,
        limit: chain,
        abortSignal: chain,
        maybeSingle: chain,
        data: rows[table],
      }

      return query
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

  return { prepare, tables }
}

Deno.test('命中模型文件缓存只核对一次会话和资料权限', async () => {
  const { prepare, tables } = request()
  const messages = await prepare()

  assert.deepEqual((messages[0].content as unknown[]).at(-1), {
    type: 'file',
    file_id: 'cached',
  })

  assert.deepEqual(tables, [
    'experience_sources',
    'experience_source_versions',
    'experience_model_files',
  ])
})

Deno.test('其他会话的附件不能复用模型缓存', async () => {
  const { prepare, tables } = request('another')

  await assert.rejects(prepare(), /会话/)
  assert.equal(tables.includes('experience_model_files'), false)
})
