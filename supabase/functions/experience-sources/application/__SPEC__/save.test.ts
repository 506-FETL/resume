import { strict as assert } from 'node:assert'
import { saveExperienceSource } from '../save.ts'

function upload(
  outcome: 'saved' | 'rejected' | 'unknown' | 'duplicate' = 'saved',
) {
  const owner = crypto.randomUUID()
  const operationId = crypto.randomUUID()
  const id = crypto.randomUUID()
  const versionId = crypto.randomUUID()
  const file = new File(['资料'], '作品集.bin')
  const uploaded: string[] = []
  const removed: string[] = []
  const commands: string[] = []

  const bucket = {
    upload(key: string, _body: ArrayBuffer, { upsert }: { upsert: boolean }) {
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
          kind: 'file',
          sourceName: file.name,
          text: '',
          blocks: [],
          extractorVersion: 1,
        },
      },
      file,
    )

  return { save, uploaded, removed, commands, versionId }
}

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
