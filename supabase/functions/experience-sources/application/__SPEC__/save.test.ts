import { strict as assert } from 'node:assert'
import { saveExperienceSource } from '../save.ts'
import { readExperienceOperation } from '../queries.ts'

function simultaneousUpload(
  stored: string,
  receipt: 'claim' | 'pending' | 'ready' = 'claim',
) {
  const reservedAt = '2026-12-23T10:11:12.123456+00:00'
  const owner = crypto.randomUUID()
  const operationId = crypto.randomUUID()
  const id = crypto.randomUUID()
  const versionId = crypto.randomUUID()
  const objectKey = [owner, id, versionId].join('/')
  const file = new File(['资料'], '作品集.bin')
  const commands: string[] = []
  let requestHash: string | undefined

  const bucket = {
    upload(key: string, _body: ArrayBuffer, { upsert }: { upsert: boolean }) {
      assert.equal(receipt, 'claim')
      assert.equal(key, objectKey)
      assert.equal(upsert, false)

      return { error: { statusCode: '409', message: '相同路径已有文件' } }
    },
    download(key: string) {
      assert.equal(key, objectKey)

      return { data: new Blob([stored]), error: null }
    },
    remove() {
      assert.fail('同一预约的原件不能删除')
    },
  }

  const admin = {
    storage: { from: () => bucket },
    rpc(name: string, args: Record<string, unknown>) {
      commands.push(name)
      assert.equal(args.p_owner, owner)
      assert.equal(args.p_operation, operationId)

      if (name === 'reserve_experience_source') {
        assert.equal(args.p_replay_only, false)
        assert.equal(args.p_source, null)
        assert.equal(typeof args.p_request_hash, 'string')
        requestHash = String(args.p_request_hash)

        if (receipt === 'pending')
          return { error: null, data: { inFlight: true, ready: false } }
        if (receipt === 'ready')
          return {
            error: null,
            data: {
              source: {
                id,
                status: 'ready',
                name: file.name,
                current_version_id: versionId,
              },
              versionId,
              ready: true,
              reused: true,
            },
          }

        return { error: null, data: { objectKey, ready: false, reservedAt } }
      }

      if (name === 'finish_experience_source') {
        const input = args.p_input as Record<string, unknown>

        assert.equal(input.requestHash, requestHash)
        assert.equal(input.reservedAt, reservedAt)

        return {
          data: {
            source: {
              id,
              name: file.name,
              status: 'ready',
              current_version_id: versionId,
            },
            versionId,
            reused: true,
          },
          error: null,
        }
      }

      assert.equal(name, 'fail_experience_source_upload')
      assert.equal(args.p_request_hash, requestHash)
      assert.equal(args.p_reserved_at, reservedAt)

      return { error: null }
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
        replayOnly: false,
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

  return { save, commands, versionId }
}

Deno.test(
  '首次并发上传遇到同一对象时核实字节，复用原件并按本操作确认',
  async () => {
    const { save, commands, versionId } = simultaneousUpload('资料')
    const result = await save()

    assert.deepEqual(commands, [
      'reserve_experience_source',
      'finish_experience_source',
    ])

    assert.equal((result as { versionId: string }).versionId, versionId)
  },
)

Deno.test(
  '已有对象与请求内容不一致时不提交，按原账号、原操作和原意图登记失败',
  async () => {
    const { save, commands } = simultaneousUpload('另一份资料')

    await assert.rejects(save, { statusCode: '409' })

    assert.deepEqual(commands, [
      'reserve_experience_source',
      'fail_experience_source_upload',
    ])
  },
)

Deno.test(
  '同号重放只核实结果，不上传、不提交，也不登记另一上传者失败',
  async () => {
    const pending = simultaneousUpload('资料', 'pending')

    await assert.rejects(pending.save, /operation_pending/)
    assert.deepEqual(pending.commands, ['reserve_experience_source'])

    const ready = simultaneousUpload('资料', 'ready')
    const result = await ready.save()

    assert.equal((result as { versionId: string }).versionId, ready.versionId)
    assert.deepEqual(ready.commands, ['reserve_experience_source'])
  },
)

Deno.test(
  '核实同号回执时提示在途和超时，另一操作已提交当前版本时优先返回结果',
  async () => {
    const owner = crypto.randomUUID()
    const operationId = crypto.randomUUID()
    const sourceId = crypto.randomUUID()
    const versionId = crypto.randomUUID()

    const operation = {
      operation_id: operationId,
      source_id: sourceId,
      version_id: versionId,
      status: 'pending',
      reused: false,
      request_hash: 'request',
      updated_at: new Date().toISOString(),
    }

    const source: {
      id: string
      current_version_id: string | null
      status: string
    } = { id: sourceId, current_version_id: null, status: 'uploading' }

    const admin = {
      from(table: string) {
        const query = {
          select(fields: string) {
            if (table === 'experience_source_operations')
              assert.ok(fields.includes('updated_at'))

            return query
          },
          eq() {
            return query
          },
          maybeSingle() {
            return {
              error: null,
              data:
                table === 'experience_source_operations' ? operation : source,
            }
          },
        }

        return query
      },
    }

    type Admin = Parameters<typeof readExperienceOperation>[0]

    const inspect = async () =>
      (await readExperienceOperation(admin as unknown as Admin, owner, {
        action: 'operation',
        operationId,
      })) as {
        inFlight: boolean
        status: string
        result: { versionId: string; reused: boolean } | null
      }

    assert.equal((await inspect()).inFlight, true)
    operation.updated_at = new Date(Date.now() - 6 * 60_000).toISOString()
    assert.equal((await inspect()).inFlight, false)
    operation.updated_at = new Date().toISOString()
    source.current_version_id = versionId
    source.status = 'ready'

    const committed = await inspect()

    assert.equal(committed.status, 'ready')
    assert.equal(committed.result?.versionId, versionId)
    assert.equal(committed.result?.reused, true)
  },
)
