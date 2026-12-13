import type { Client } from 'pg'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { setTimeout } from 'node:timers/promises'
import * as Automerge from '@automerge/automerge'

export const owner = randomUUID()

export const other = randomUUID()

const basics = { name: '林晓' }

export const initial = { content: '原稿' }

export const patch = { self_evaluation: { content: '新版' } }

export function document(resumeId: string) {
  return Automerge.from({
    _metadata: { userId: owner, resumeId, version: 1 },
    basics,
    self_evaluation: initial,
  })
}

type Resume = ReturnType<typeof document>

export function edit(base: Resume, content = patch.self_evaluation.content) {
  return Automerge.change(Automerge.clone(base), (next) => {
    next.self_evaluation.content = content
  })
}

export function snapshot(doc: Resume) {
  return {
    document_data: Buffer.from(Automerge.save(doc)).toString('base64'),
    heads: Automerge.getHeads(doc),
    document_version: doc._metadata.version,
    metadata: { docMetadata: doc._metadata },
  }
}

type Save = {
  userId?: string
  doc?: ReturnType<typeof snapshot>
  config?: Record<string, unknown>
  heads?: string[] | null
  updatedAt?: string | null
}

export async function save(client: Client, base: Resume, request: Save = {}) {
  const params: unknown[] = [
    base._metadata.resumeId,
    request.userId ?? owner,
    request.doc ?? snapshot(base),
    request.config ?? {},
    request.heads ?? null,
  ]

  if (request.updatedAt !== undefined) params.push(request.updatedAt)

  const { rows } = await client.query(
    `SELECT public.save_resume_document($1, $2, $3, $4, $5${params.length === 6 ? ', $6' : ''}) AS receipt`,
    params,
  )

  return rows[0].receipt
}

export async function read(client: Client, base: Resume) {
  // 使用数据库生成的 JSON 保留微秒精度，避免 JS Date 截断基线。
  const { rows } = await client.query(
    `SELECT to_jsonb(c) AS config, to_jsonb(d) AS document
     FROM public.resume_config c
     LEFT JOIN public.automerge_documents d USING (resume_id)
     WHERE c.resume_id = $1`,
    [base._metadata.resumeId],
  )

  assert.equal(rows.length, 1)

  return rows[0]
}

export async function checkSnapshot(client: Client, doc: Resume) {
  const { rows } = await client.query(
    'SELECT * FROM public.get_automerge_snapshot($1, $2)',
    [doc._metadata.resumeId, owner],
  )

  assert.equal(rows.length, 1)

  const loaded = Automerge.load<Resume>(
    Buffer.from(rows[0].document_data, 'base64'),
  )

  const { document: stored } = await read(client, doc)

  assert.deepEqual(Automerge.getHeads(loaded), Automerge.getHeads(doc))
  assert.deepEqual(Automerge.toJS(loaded), Automerge.toJS(doc))
  assert.deepEqual(stored.heads, Automerge.getHeads(doc))
  assert.equal(stored.document_version, doc._metadata.version)
  assert.deepEqual(stored.metadata.docMetadata, doc._metadata)
  assert.equal(stored.user_id, owner)
}

export async function create(
  client: Client,
  updatedAt: string | null = '2026-01-01',
) {
  const base = document(randomUUID())

  await client.query(
    `INSERT INTO public.resume_config (
       resume_id, display_name, description, basics, self_evaluation,
       template_binding, updated_at
     ) VALUES ($1, '测试简历', '合成数据', $2, $3, $4, $5)`,
    [base._metadata.resumeId, basics, initial, { version: '1.0' }, updatedAt],
  )

  return base
}

export async function waitForLock(first: Client, secondPid: number) {
  // 确认第二次保存真的在等待第一笔事务，避免串行执行也通过并发测试。
  const deadline = Date.now() + 3000

  while (Date.now() < deadline) {
    const { rows } = await first.query(
      'SELECT pg_backend_pid() = ANY(pg_blocking_pids($1)) AS waiting',
      [secondPid],
    )

    if (rows[0].waiting) return

    await setTimeout(10)
  }

  assert.fail('第二条连接未等待第一笔保存事务')
}
