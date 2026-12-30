import { strict as assert } from 'node:assert'
import { PDFDocument } from 'npm:pdf-lib@1.17.1'
import { hashExperienceBytes } from '../../../shared/experience-source-contract.ts'
import { saveExperienceSource } from '../save.ts'

function upload(
  outcome: 'saved' | 'rejected' | 'unknown' | 'duplicate' = 'saved',
  file = new File(['资料'], '作品集.bin'),
  kind: 'file' | 'pdf' | 'text' = 'file',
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
      assert.equal(args.p_operation, operationId)

      const input = args.p_input as Record<string, unknown>

      assert.equal(input.objectKey, uploaded.at(-1))
      assert.equal(typeof input.requestHash, 'string')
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

  const save = () =>
    saveExperienceSource(
      admin as unknown as Admin,
      owner,
      {
        action: 'save',
        name: file.name,
        operationId,
        extracted: {
          kind,
          sourceName: file.name,
          text: kind === 'text' ? '资料' : '',
          blocks: [],
          extractorVersion: 1,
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

Deno.test('文本原件只读取一次，校验通过后直接上传', async () => {
  const text = new File([' 资料\r\n'], '经历.txt')
  const read = text.arrayBuffer.bind(text)
  let reads = 0

  text.arrayBuffer = () => {
    reads++

    return read()
  }

  const plain = upload('saved', text, 'text')

  await plain.save()
  assert.equal(reads, 1)
  assert.equal(plain.contentHash(), await hashExperienceBytes(await read()))
})

Deno.test('PDF 只计算一次原件摘要，上传内容和落库摘要一致', async () => {
  const document = await PDFDocument.create()

  document.addPage()

  const bytes = new Uint8Array(await document.save({ useObjectStreams: false }))
  const pdf = upload('saved', new File([bytes], '经历.pdf'), 'pdf')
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
