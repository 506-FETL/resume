import type { TestContext } from 'node:test'
import type { ClientConfig } from 'pg'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import * as Automerge from '@automerge/automerge'
import { Client } from 'pg'
import {
  checkSnapshot,
  create,
  document,
  edit,
  initial,
  other,
  owner,
  patch,
  read,
  save,
  snapshot,
  waitForLock,
} from './fixture.ts'

export async function checkSave(
  t: TestContext,
  admin: Client,
  options: ClientConfig,
) {
  const first = new Client(options)
  const second = new Client(options)

  await admin.query('INSERT INTO auth.users (id) VALUES ($1), ($2)', [
    owner,
    other,
  ])

  try {
    for (const client of [first, second]) {
      await client.connect()
      await client.query('SET ROLE authenticated')

      await client.query(
        "SELECT set_config('request.jwt.claim.sub', $1, false)",
        [owner],
      )
    }

    await t.test('匿名、跨账户、伪造归属和不存在的简历均不能保存', async () => {
      const base = await create(first)
      const before = await read(first, base)
      const denied = { code: '42501' }

      const { rows } = await admin.query(
        `SELECT prosecdef, has_function_privilege('anon', oid, 'EXECUTE') AS anonymous
         FROM pg_proc WHERE oid = 'public.save_resume_document'::regproc`,
      )

      assert.deepEqual(rows, [{ prosecdef: false, anonymous: false }])
      await assert.rejects(save(first, document(randomUUID())), denied)
      await assert.rejects(save(first, base, { userId: other }), denied)

      try {
        await second.query('SET ROLE anon')
        await assert.rejects(save(second, base), denied)
        await second.query('SET ROLE authenticated')

        await second.query(
          "SELECT set_config('request.jwt.claim.sub', $1, false)",
          [other],
        )

        await assert.rejects(save(second, base), denied)
        await assert.rejects(save(second, base, { userId: other }), denied)
      } finally {
        await second.query('SET ROLE authenticated')

        await second.query(
          "SELECT set_config('request.jwt.claim.sub', $1, false)",
          [owner],
        )
      }

      assert.deepEqual(await read(first, base), before)
    })

    await t.test('拒绝非正文列及无效文档，两个表均保持原样', async () => {
      const base = await create(first)
      const before = await read(first, base)
      const invalid = { code: '22023' }

      for (const key of [
        'user_id',
        'resume_id',
        'display_name',
        'linked_jd_text',
      ]) {
        await assert.rejects(
          save(first, base, { config: { ...patch, [key]: other } }),
          invalid,
        )
      }

      for (const bad of [
        { heads: [] },
        { document_data: 'YWJj' },
        { document_version: 0 },
      ]) {
        await assert.rejects(
          save(first, base, { doc: { ...snapshot(base), ...bad } }),
          invalid,
        )
      }

      assert.deepEqual(await read(first, base), before)
    })

    await t.test(
      '首次初始化只创建文档，保留表单时间，旧读取接口可重新打开',
      async () => {
        const base = await create(first)
        const before = await read(first, base)
        const receipt = await save(first, base)
        const after = await read(second, base)

        assert.deepEqual(after.config, before.config)
        assert.equal(receipt.updated_at, before.config.updated_at)
        await checkSnapshot(second, base)
        assert.deepEqual(await save(first, base), receipt)
        assert.deepEqual(await read(second, base), after)

        await assert.rejects(save(second, edit(base), { config: patch }), {
          code: '40001',
        })
      },
    )

    await t.test(
      '旧版 Base64 文档可续写，恢复后模板、顺序和正文一并生效',
      async () => {
        const base = await create(first)
        const legacy = snapshot(base)

        await first.query(
          `INSERT INTO public.automerge_documents (
           resume_id, user_id, document_data, heads, metadata
         ) VALUES ($1, $2, $3, $4, $5)`,
          [
            base._metadata.resumeId,
            owner,
            Buffer.from(legacy.document_data),
            legacy.heads,
            legacy.metadata,
          ],
        )

        await checkSnapshot(second, base)

        const config = {
          ...patch,
          type: 'classic',
          template_binding: { version: '2.0' },
          order: ['selfEvaluation', 'basics'],
        }

        const next = Automerge.change(Automerge.clone(base), (draft) => {
          draft.self_evaluation.content = config.self_evaluation.content

          Object.assign(draft, {
            type: config.type,
            templateBinding: config.template_binding,
            order: config.order,
          })
        })

        const before = await read(second, base)

        const receipt = await save(first, next, {
          config,
          heads: legacy.heads,
          updatedAt: before.config.updated_at,
        })

        assert.equal(receipt.type, config.type)

        assert.deepEqual((await read(second, next)).config, {
          ...before.config,
          ...config,
          updated_at: receipt.updated_at,
        })

        await checkSnapshot(second, next)
      },
    )

    await t.test(
      '栏目更新保留未提交字段，回执丢失后仅相同内容可重试',
      async () => {
        const base = await create(first)
        const next = edit(base)
        const before = await save(first, base)
        const { config } = await read(second, base)

        const request = {
          config: patch,
          heads: Automerge.getHeads(base),
          updatedAt: before.updated_at,
        }

        const receipt = await save(first, next, request)
        const after = await read(second, next)

        const { resume_id, display_name, description, type, updated_at } =
          after.config

        assert.notEqual(updated_at, before.updated_at)
        assert.deepEqual(after.config, { ...config, ...patch, updated_at })

        assert.deepEqual(receipt, {
          resume_id,
          display_name,
          description,
          type,
          updated_at,
        })

        await checkSnapshot(second, next)
        assert.deepEqual(await save(second, next, request), receipt)

        await assert.rejects(
          save(first, next, {
            ...request,
            config: { self_evaluation: initial },
          }),
          { code: '40001' },
        )

        assert.deepEqual(await read(first, next), after)
      },
    )

    await t.test(
      '表单单独更新后拒绝过期时间和空基线，真实空时间允许匹配',
      async () => {
        const base = await create(first, null)

        await save(first, base, { updatedAt: null })

        await second.query(
          "UPDATE public.resume_config SET description = '外部更新' WHERE resume_id = $1",
          [base._metadata.resumeId],
        )

        const before = await read(first, base)
        const next = edit(base)
        const request = { config: patch, heads: Automerge.getHeads(base) }

        for (const updatedAt of [null, '2026-01-01']) {
          await assert.rejects(save(first, next, { ...request, updatedAt }), {
            code: '40001',
          })

          assert.deepEqual(await read(second, base), before)
        }

        const saved = await save(first, next, {
          ...request,
          updatedAt: before.config.updated_at,
        })

        assert.equal(saved.description, '外部更新')
        await checkSnapshot(second, next)
      },
    )

    for (const table of ['automerge_documents', 'resume_config']) {
      await t.test(
        `${table} 写入后抛错，两张表同时回滚，重试后可读回`,
        async () => {
          const base = await create(first)

          await save(first, base)

          const before = await read(second, base)
          const next = edit(base)
          const request = { config: patch, heads: Automerge.getHeads(base) }

          await first.query("SELECT set_config('p0.fail_on', $1, false)", [
            table,
          ])

          try {
            await assert.rejects(save(first, next, request), {
              code: 'P0001',
              message: `P0 ${table}`,
            })

            assert.deepEqual(await read(second, base), before)
          } finally {
            await first.query('RESET p0.fail_on')
          }

          await save(first, next, request)
          await checkSnapshot(second, next)

          assert.deepEqual(
            (await read(second, next)).config.self_evaluation,
            patch.self_evaluation,
          )
        },
      )
    }

    for (const existing of [false, true]) {
      await t.test(
        `${existing ? '同一组 heads 并发更新' : '并发首次保存'}，旧稿不能覆盖先提交的内容`,
        async () => {
          const base = await create(first)
          const winner = edit(base)
          const stale = edit(base, '旧稿')
          const heads = existing ? Automerge.getHeads(base) : null
          const { rows } = await second.query('SELECT pg_backend_pid() AS pid')

          if (existing) await save(first, base)

          await first.query('BEGIN')

          try {
            await save(first, winner, { config: patch, heads })

            const pending = Promise.allSettled([
              save(second, stale, {
                config: { self_evaluation: stale.self_evaluation },
                heads,
              }),
            ])

            await waitForLock(first, rows[0].pid)
            await first.query('COMMIT')

            const [result] = await pending

            assert.equal(result.status, 'rejected')
            assert.equal(result.reason.code, '40001')
          } catch (error) {
            await first.query('ROLLBACK')

            throw error
          }

          await checkSnapshot(second, winner)

          assert.deepEqual(
            (await read(second, winner)).config.self_evaluation,
            patch.self_evaluation,
          )
        },
      )
    }
  } finally {
    await Promise.all([first.end(), second.end()])

    await admin.query('DELETE FROM auth.users WHERE id IN ($1, $2)', [
      owner,
      other,
    ])
  }
}
