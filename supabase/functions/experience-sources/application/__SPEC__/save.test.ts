import { strict as assert } from 'node:assert'
import { hashExperienceBytes } from '../../../shared/experience-source-contract.ts'
import { saveExperienceSource } from '../save.ts'

function upload(
  outcome: 'saved' | 'rejected' | 'unknown' | 'duplicate' = 'saved',
  file = new File(['资料'], '作品集.bin'),
) {
  const owner = crypto.randomUUID()
  const operationId = crypto.randomUUID()
  const id = crypto.randomUUID()
  const versionId = crypto.randomUUID()
  const uploaded: string[] = []
  const removed: string[] = []
  const commands: string[] = []
  let contentHash: unknown

  const bucket = {
    async upload(
      key: string,
      bytes: ArrayBuffer,
      { upsert }: { upsert: boolean },
    ) {
      assert.deepEqual(new Uint8Array(bytes), await file.bytes())
      assert.ok(key.startsWith(owner + '/'))
      assert.equal(upsert, false)
      uploaded.push(key)

      return { error: outcome === 'duplicate' ? { statusCode: '409' } : null }
    },
    remove(keys: string[]) {
      removed.push(...keys)

      return { error: null }
    },
  }

  const admin = {
    storage: { from: () => bucket },
    rpc(name: string, args: Record<string, unknown>) {
      commands.push(name)
      assert.equal(name, 'save_experience_source')
      assert.equal(args.p_owner, owner)

      const input = args.p_input as Record<string, unknown>

      assert.equal(args.p_operation, input.sourceId ?? operationId)

      if (input.sourceId) assert.equal(input.expectedVersionId, versionId)

      assert.equal(input.objectKey, uploaded.at(-1))
      assert.equal('requestHash' in input, false)
      contentHash = input.contentHash
      assert.equal(input.fileSize, file.size)
      assert.ok(!('bytes' in input || 'hash' in input))

      if (outcome === 'rejected')
        return { error: { code: 'P0001', message: 'source_version_conflict' } }
      if (outcome === 'unknown')
        return { error: { code: '', message: 'Network error' } }

      return {
        data: {
          source: {
            id,
            name: file.name,
            status: 'ready',
            current_version_id: versionId,
          },
          versionId,
          reused: false,
          unusedObjectKey: uploaded.length === 1 ? null : input.objectKey,
        },
        error: null,
      }
    },
  }

  type Admin = Parameters<typeof saveExperienceSource>[0]

  const save = (replace = false) =>
    saveExperienceSource(
      admin as unknown as Admin,
      owner,
      {
        action: 'save',
        name: file.name,
        ...(replace
          ? { sourceId: id, expectedVersionId: versionId }
          : { operationId }),
        extracted: {
          kind: 'file',
          sourceName: file.name,
          text: '',
        },
      },
      file,
    )

  return {
    save,
    uploaded,
    removed,
    commands,
    versionId,
    contentHash: () => contentHash,
  }
}

Deno.test('换版仅用资料编号和原修订，按原字节上传', async () => {
  const { save, uploaded, removed } = upload()

  await save(true)
  assert.equal(uploaded.length, 1)
  assert.deepEqual(removed, [])
})

Deno.test('文本原件只读取一次，校验通过后直接上传', async () => {
  const text = new File([' 资料\r\n'], '经历.txt')
  const read = text.arrayBuffer.bind(text)
  let reads = 0

  text.arrayBuffer = () => {
    reads++

    return read()
  }

  const plain = upload('saved', text)

  await plain.save()
  assert.equal(reads, 1)
  assert.equal(plain.contentHash(), await hashExperienceBytes(await read()))
})

Deno.test('PDF 只计算一次原件摘要，上传内容和落库摘要一致', async () => {
  const bytes = new TextEncoder().encode('%PDF-1.7\n\0资料\r\n')
  const pdf = upload('saved', new File([bytes], '经历.pdf'))
  const digest = crypto.subtle.digest
  let hashes = 0

  try {
    crypto.subtle.digest = (algorithm, data) => {
      if (data.byteLength === bytes.length) hashes++

      return digest.call(crypto.subtle, algorithm, data)
    }

    await pdf.save()
    assert.equal(hashes, 1)
  } finally {
    crypto.subtle.digest = digest
  }

  assert.equal(pdf.contentHash(), await hashExperienceBytes(bytes))
})

Deno.test('先上传独立原件，再单次提交。重试只清理本次多传的原件', async () => {
  const { save, uploaded, removed, commands, versionId } = upload()

  await save()

  const result = await save()

  assert.equal((result as { versionId: string }).versionId, versionId)

  assert.deepEqual(commands, [
    'save_experience_source',
    'save_experience_source',
  ])

  assert.notEqual(uploaded[0], uploaded[1])
  assert.deepEqual(removed, [uploaded[1]])
})

Deno.test(
  '事务拒绝时清理本次原件，丢失回执时保留可能已经提交的原件',
  async () => {
    const rejected = upload('rejected')

    await assert.rejects(rejected.save, { code: 'P0001' })
    assert.deepEqual(rejected.removed, rejected.uploaded)

    const unknown = upload('unknown')

    await assert.rejects(unknown.save, { message: 'Network error' })
    assert.deepEqual(unknown.removed, [])
  },
)

Deno.test('存储冲突时不重新下载或删除其他原件，也不落库', async () => {
  const { save, commands, removed } = upload('duplicate')

  await assert.rejects(save, { statusCode: '409' })
  assert.deepEqual(commands, [])
  assert.deepEqual(removed, [])
})

Deno.test('粘贴文字以实际正文分块，保留标点、跨段位置和完整字符', async () => {
  const first = '一'.repeat(1900) + '。'
  const text = first + '二'.repeat(2399) + '😀结束\n\n第二段'

  const admin = {
    rpc(
      _name: string,
      {
        p_input,
      }: {
        p_input: {
          blocks: { text: string; start: number; end: number }[]
          objectKey: string | null
        }
      },
    ) {
      assert.equal(p_input.objectKey, null)

      const { blocks } = p_input

      assert.equal(blocks[0].text, first)
      assert.equal(blocks[2].text, '😀结束')
      assert.equal(blocks[3].text, '第二段')

      for (const b of blocks) assert.equal(text.slice(b.start, b.end), b.text)

      return {
        data: {
          source: { id: crypto.randomUUID() },
          versionId: crypto.randomUUID(),
        },
        error: null,
      }
    },
  }

  await saveExperienceSource(
    admin as unknown as Parameters<typeof saveExperienceSource>[0],
    crypto.randomUUID(),
    {
      action: 'save',
      operationId: crypto.randomUUID(),
      name: '经历',
      extracted: { kind: 'paste', sourceName: '经历', text },
    },
    null,
  )
})
