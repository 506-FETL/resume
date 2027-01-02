import { strict as assert } from 'node:assert'
import { prepareFileMessages } from '../file-input.ts'

function request(conversation?: string, original?: Blob, personal = false) {
  const controller = new AbortController()
  const tables: string[] = []

  const rows: Record<string, unknown> = {
    experience_sources: [{ id: 'source', conversation_id: conversation }],
    experience_model_files: original ? null : { file_id: 'cached' },
    experience_source_versions: [
      {
        source_id: 'source',
        id: 'version',
        file_name: '示例.pdf',
        file_size: original?.size ?? 300,
        object_key: 'path',
      },
    ],
  }

  const admin = {
    storage: {
      from: () => ({ download: async () => ({ data: original }) }),
    },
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
      personal,
      signal: controller.signal,
      uploadUrl: 'https://model.invalid/files',
    })

  return { prepare, tables, controller }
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

Deno.test('首次上传保留原件字节，整批取消时中止模型附件上传', async () => {
  const bytes = Uint8Array.of(0x25, 0x50, 0x44, 0x46, 0, 128, 255)
  const { prepare, controller } = request(undefined, new Blob([bytes]))
  const previous = globalThis.fetch

  globalThis.fetch = async (_, init) => {
    const file = (init?.body as FormData).get('file') as File

    assert.equal(file.name, '示例.pdf')
    assert.deepEqual(new Uint8Array(await file.arrayBuffer()), bytes)
    assert.equal(init?.signal, controller.signal)
    controller.abort()

    throw init.signal.reason
  }

  try {
    await assert.rejects(prepare, { name: 'AbortError' })
  } finally {
    globalThis.fetch = previous
  }
})

Deno.test('模型拒绝原件时不根据上游文案断定文件损坏或已加密', async () => {
  const { prepare } = request(undefined, new Blob(['pdf']))
  const previous = globalThis.fetch
  let canceled = false

  globalThis.fetch = async () =>
    new Response(
      new ReadableStream({
        start(controller) {
          controller.enqueue(
            new TextEncoder().encode(
              JSON.stringify({ error: { message: 'cannot check encryption' } }),
            ),
          )
        },
        cancel() {
          canceled = true
        },
      }),
      { status: 422, headers: { 'content-type': 'application/json' } },
    )

  try {
    await assert.rejects(prepare, { code: 'file_unreadable', status: 400 })
    assert.equal(canceled, true)
  } finally {
    globalThis.fetch = previous
  }
})

Deno.test('个人连接的原件不读取或更新平台文件 ID', async () => {
  const { prepare, tables } = request(undefined, new Blob(['sample']), true)
  const previous = globalThis.fetch

  globalThis.fetch = async () =>
    Response.json({
      id: 'personal',
      expires_at: Math.floor(Date.now() / 1000) + 3600,
    })

  try {
    const messages = await prepare()

    assert.deepEqual((messages[0].content as unknown[]).at(-1), {
      type: 'file',
      file_id: 'personal',
    })

    assert.ok(!tables.includes('experience_model_files'))
  } finally {
    globalThis.fetch = previous
  }
})
