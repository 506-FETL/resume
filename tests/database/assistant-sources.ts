import type { ClientConfig } from 'pg'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { Client } from 'pg'
import { other, owner, waitForLock } from './fixture.ts'

const migrations = [
  '20260804000001_add_ai_conversations',
  '20260804000002_add_ai_messages',
  '20260805000001_add_ai_conversation_search',
  '20260817000003_add_ai_conversation_resume_binding',
  '20261013092227_truncate_ai_messages',
  '20261114123139_assistant_context_checkpoints',
  '20261114123149_experience_sources',
  '20261115074802_career_archive_name_dedup',
  '20261115090242_file_previews',
  '20261115102101_assistant_conversation_files',
  '20261117053149_career_archive_original_files',
  '20261223060000_experience_write_intent',
  '20261223062000_assistant_message_edits',
  '20261223071000_assistant_branch_writes',
  '20261223074000_experience_revision',
  '20261223081000_assistant_conversation_removal',
  '20261223092000_assistant_source_versions',
  '20261223092100_experience_upload_reservations',
  '20261229113000_checkpoint',
  '20261229130000_source_row_locks',
]

interface Upload {
  ownerId: string
  operation: string
  requestHash: string
  reservedAt?: string
  name: string
  hash: string
  kind: 'file' | 'image'
  conversationId?: string
  target?: { id: string; updated_at: string }
}

function upload(fields: Partial<Upload> = {}): Upload {
  return {
    ownerId: owner,
    operation: randomUUID(),
    requestHash: randomUUID(),
    name: '作品集',
    hash: randomUUID(),
    kind: 'file',
    ...fields,
  }
}

function retry(input: Upload) {
  return upload({
    ...input,
    reservedAt: undefined,
    operation: randomUUID(),
    requestHash: randomUUID(),
  })
}

async function reserve(client: Client, input: Upload, verify = false) {
  const { rows } = await client.query(
    'select public.reserve_experience_source($1,$2,$3,$4,$5,$6,$7,true,$8,null,$9,$10) as receipt',
    [
      input.ownerId,
      input.operation,
      input.target?.id ?? null,
      input.name,
      input.kind,
      input.hash,
      input.requestHash,
      input.conversationId ?? null,
      input.target?.updated_at ?? null,
      verify,
    ],
  )

  const { reservedAt, ...receipt } = rows[0].receipt

  if (reservedAt) input.reservedAt = reservedAt

  return receipt
}

async function finish(client: Client, input: Upload) {
  const { rows } = await client.query(
    'select public.finish_experience_source($1,$2,$3) as receipt',
    [
      input.ownerId,
      input.operation,
      {
        requestHash: input.requestHash,
        reservedAt: input.reservedAt,
        kind: input.kind,
        sourceName: input.name,
        contentHash: input.hash,
        text: '',
        textLength: 0,
        blocks: [],
        extractorVersion: 1,
        fileName: '作品集.bin',
        fileMime: 'application/octet-stream',
        fileSize: 8,
      },
    ],
  )

  return rows[0].receipt
}

function fail(client: Client, input: Upload) {
  return client.query(
    'select public.fail_experience_source_upload($1,$2,$3,$4)',
    [
      input.ownerId,
      input.operation,
      input.requestHash,
      input.reservedAt ?? null,
    ],
  )
}

async function afterCommit<T>(
  first: Client,
  secondPid: number,
  pending: Promise<T>,
) {
  // 先接住并发查询的错误，确保等待锁超时也能释放第一笔事务。
  const result = pending.then(
    (value) => ({ value }),
    (error) => ({ error }),
  )

  try {
    await waitForLock(first, secondPid)
    await first.query('COMMIT')
  } catch (error) {
    await first.query('ROLLBACK')

    throw error
  }

  const outcome = await result

  if ('error' in outcome) throw outcome.error

  return outcome.value
}

async function assertStillUploading(client: Client, input: Upload) {
  const { rows } = await client.query(
    'select status, updated_at=$3::timestamptz as unchanged from public.experience_source_operations where owner_id=$1 and operation_id=$2',
    [input.ownerId, input.operation, input.reservedAt],
  )

  assert.deepEqual(rows, [{ status: 'pending', unchanged: true }])
}

async function checkSameOperation(
  first: Client,
  second: Client,
  secondPid: number,
) {
  const initial = upload()
  const duplicate = { ...initial }

  await first.query('BEGIN')

  const original = await reserve(first, initial)

  const repeated = await afterCommit(
    first,
    secondPid,
    reserve(second, duplicate),
  )

  assert.ok(initial.reservedAt)
  assert.deepEqual(repeated, { ready: false, inFlight: true })
  assert.equal(duplicate.reservedAt, undefined)
  await fail(second, duplicate)
  await assert.rejects(finish(second, duplicate), /operation_pending/)
  await assertStillUploading(first, initial)

  const remove = () =>
    first.query('select public.begin_delete_archived_source($1,$2,$3)', [
      owner,
      original.source.id,
      original.source.updated_at,
    ])

  await assert.rejects(remove(), /upload_in_progress/)

  // 不实际等待五分钟。只在临时库中将本轮的预约时间移到保护期之前。
  await first.query(
    "update public.experience_source_operations set updated_at=clock_timestamp()-interval '6 minutes' where owner_id=$1 and operation_id=$2",
    [owner, initial.operation],
  )

  const reclaimed = await reserve(second, duplicate, true)

  assert.equal(reclaimed.objectKey, original.objectKey)
  assert.ok(duplicate.reservedAt)
  assert.notEqual(duplicate.reservedAt, initial.reservedAt)
  await fail(first, initial)
  await assert.rejects(finish(first, initial), /operation_pending/)
  await assertStillUploading(second, duplicate)
  await assert.rejects(remove(), /upload_in_progress/)

  const saved = await finish(second, duplicate)

  assert.equal(saved.versionId, original.versionId)
  assert.deepEqual(await finish(first, initial), saved)
  await fail(first, initial)
  assert.equal((await reserve(first, initial, true)).ready, true)
}

async function checkUploads(
  first: Client,
  second: Client,
  secondPid: number,
  conversationId: string,
) {
  await checkSameOperation(first, second, secondPid)

  const file = upload()
  const sibling = retry(file)

  await first.query('BEGIN')

  const original = await reserve(first, file)

  const concurrent = await afterCommit(
    first,
    secondPid,
    reserve(second, sibling),
  )

  assert.equal(original.ready, false)
  assert.ok(original.objectKey)
  assert.deepEqual(concurrent, original)

  for (const fields of [
    { name: '作品集副本' },
    { hash: randomUUID() },
    { ownerId: other },
    { conversationId },
    { kind: 'image' as const },
  ]) {
    const separate = await reserve(first, { ...retry(file), ...fields })

    assert.notEqual(separate.source.id, original.source.id)
    assert.notEqual(separate.objectKey, original.objectKey)
  }

  await assert.rejects(
    reserve(first, { ...file, requestHash: sibling.requestHash }, true),
    /operation_conflict/,
  )

  await assert.rejects(
    finish(first, { ...file, hash: randomUUID() }),
    /operation_conflict/,
  )

  const stillUploading = retry(file)
  const lateFailure = retry(file)
  const reconnect = retry(file)

  for (const pending of [stillUploading, lateFailure, reconnect])
    assert.deepEqual(await reserve(first, pending), original)

  await fail(first, file)

  await assertStillUploading(second, sibling)

  const sourceStatus = await first.query(
    'select status from public.experience_sources where id=$1',
    [original.source.id],
  )

  assert.equal(sourceStatus.rows[0].status, 'uploading')

  assert.deepEqual(await reserve(second, sibling, true), {
    ready: false,
    inFlight: true,
  })

  const saved = await finish(second, sibling)

  assert.equal(saved.versionId, original.versionId)
  assert.equal(saved.reused, false)
  assert.equal(saved.unusedObjectKey, undefined)
  await fail(first, file)
  await fail(first, lateFailure)
  assert.equal((await reserve(first, lateFailure, true)).ready, true)

  const repeated = { ...reconnect, reservedAt: undefined }
  const recoveredReceipt = await reserve(first, repeated, true)

  assert.equal(recoveredReceipt.ready, true)
  assert.equal(recoveredReceipt.versionId, saved.versionId)
  assert.equal(repeated.reservedAt, undefined)
  await assertStillUploading(first, reconnect)

  // 另一请求已经完成，不表示所有客户端都已把原件传完。最后一个上传者退出前禁止清理。
  await assert.rejects(
    first.query('select public.begin_delete_archived_source($1,$2,$3)', [
      owner,
      saved.source.id,
      saved.source.updated_at,
    ]),
    /upload_in_progress/,
  )

  const late = await finish(first, stillUploading)

  assert.equal(late.reused, true)
  assert.equal(late.unusedObjectKey, undefined)
  assert.equal(late.versionId, saved.versionId)
  assert.equal(late.source.updated_at, saved.source.updated_at)

  // 只剩被同号重放的上传者。它的领取凭据必须仍能阻止删除，直到它自己完成。
  await assert.rejects(
    first.query('select public.begin_delete_archived_source($1,$2,$3)', [
      owner,
      saved.source.id,
      saved.source.updated_at,
    ]),
    /upload_in_progress/,
  )

  assert.equal((await finish(first, reconnect)).reused, true)
  assert.equal((await reserve(first, file, true)).ready, true)
  assert.equal((await reserve(first, retry(file))).versionId, saved.versionId)

  const versions = await first.query(
    'select id, object_key from public.experience_source_versions where source_id=$1',
    [saved.source.id],
  )

  assert.deepEqual(versions.rows, [
    { id: saved.versionId, object_key: original.objectKey },
  ])

  const interrupted = upload()
  const firstClaim = await reserve(first, interrupted)

  await fail(first, interrupted)

  const fresh = retry(interrupted)
  const recovered = await reserve(second, fresh)

  assert.equal(recovered.source.status, 'uploading')
  assert.equal(recovered.objectKey, firstClaim.objectKey)
  await finish(second, fresh)
  assert.equal((await reserve(first, interrupted, true)).ready, true)

  return { saved, file }
}

interface SourceReceipt {
  source: { id: string; updated_at: string }
  versionId: string
}

function cite(receipt: SourceReceipt) {
  return {
    type: 'reference',
    kind: 'experience',
    id: receipt.source.id,
    versionId: receipt.versionId,
    label: '作品集',
  }
}

async function checkRewrite(
  admin: Client,
  first: Client,
  second: Client,
  secondPid: number,
  conversationId: string,
  anotherConversation: string,
  saved: SourceReceipt,
  file: Upload,
) {
  const question = randomUUID()
  const answer = randomUUID()
  const submission = randomUUID()

  const branch = [
    { id: question, revision: 0 },
    { id: answer, revision: 0 },
  ]

  await second.query('SET ROLE authenticated')

  await second.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [
    owner,
  ])

  async function write(id: string, parts: unknown[], checkOnly = false) {
    const { rows } = await second.query(
      'select to_jsonb(m) as message from public.write_ai_message($1,$2,$3,$4,$5,$6,$7,$8) m',
      [
        conversationId,
        owner,
        id,
        id === answer ? 'assistant' : 'user',
        JSON.stringify(parts),
        id === answer ? question : null,
        id === submission ? JSON.stringify(branch) : null,
        checkOnly,
      ],
    )

    return rows[0].message
  }

  await write(question, [{ type: 'text', text: '原提问' }])
  await write(answer, [{ type: 'text', text: '原回答' }])

  const empty = randomUUID()

  const created = (
    await admin.query(
      'insert into public.ai_conversations(id,user_id) values ($1,$2) returning updated_at::text as stamp',
      [empty, owner],
    )
  ).rows[0]

  const discard = async (id: string, stamp: string) =>
    (
      await second.query(
        'select public.discard_empty_ai_conversation($1,$2,$3) as done',
        [id, owner, stamp],
      )
    ).rows[0].done

  const current = (
    await admin.query(
      'select updated_at::text as stamp from public.ai_conversations where id=$1',
      [conversationId],
    )
  ).rows[0]

  assert.equal(await discard(conversationId, current.stamp), false)

  await second.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [
    other,
  ])

  await assert.rejects(discard(empty, created.stamp), { code: '42501' })

  await second.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [
    owner,
  ])

  assert.equal(await discard(empty, '2020-01-01'), false)
  assert.equal(await discard(empty, created.stamp), true)
  assert.equal(await discard(empty, created.stamp), false)

  // 旧回答正在编辑，触发器已清掉当时的摘要。此时不能再用尚未提交的旧视图生成摘要。
  const laterQuestion = randomUUID()

  await write(laterQuestion, [{ type: 'text', text: '后续提问' }])
  await admin.query('begin')

  try {
    await admin.query("select set_config('request.jwt.claim.sub',$1,true)", [
      owner,
    ])

    await admin.query('set local role authenticated')

    await admin.query(
      `select public.edit_assistant_message($1,$2,
        '[{"type":"text","text":"原回答"}]', '[{"type":"text","text":"已编辑"}]')`,
      [conversationId, answer],
    )

    await second.query("set lock_timeout='500ms'")

    await assert.rejects(
      second.query(
        "select public.save_ai_context_checkpoint($1,null,false,3,0,$2,'过期摘要','v1',8)",
        [conversationId, laterQuestion],
      ),
      { code: 'PS409' },
    )
  } finally {
    await admin.query('rollback')
    await second.query('reset lock_timeout')

    await admin.query('delete from public.ai_messages where id=$1', [
      laterQuestion,
    ])
  }

  // 其他操作锁住较早消息时，摘要仍能保存。缺失或修订不符的分支不能落库。
  const checkpoint = (count: number, revision: number) =>
    second.query(
      "select public.save_ai_context_checkpoint($1,null,false,$2,$3,$4,'内容摘要','v1',8) as result",
      [conversationId, count, revision, answer],
    )

  const legacyCheckpoint = (messages: typeof branch) =>
    second.query(
      "select public.save_ai_context_checkpoint($1,null,false,$2::jsonb,$3,'旧页面摘要','v1',8) as result",
      [conversationId, JSON.stringify(messages), answer],
    )

  await assert.rejects(legacyCheckpoint([...branch].reverse()), {
    code: 'PS409',
  })

  await assert.rejects(checkpoint(1, 0), { code: 'PS409' })
  await assert.rejects(checkpoint(2, 1), { code: 'PS409' })
  await admin.query('begin')

  try {
    await admin.query(
      'select id from public.ai_messages where id=$1 for update',
      [question],
    )

    await second.query("set lock_timeout='500ms'")
    await second.query('begin')

    try {
      assert.ok((await legacyCheckpoint(branch)).rows[0].result)
    } finally {
      await second.query('rollback')
    }

    assert.ok((await checkpoint(2, 0)).rows[0].result)
    await assert.rejects(checkpoint(2, 0), { code: 'PS409' })
  } finally {
    await admin.query('rollback')
    await second.query('reset lock_timeout')
  }

  // 用对话列表与消息页的真实投影读取，并验证另一个账号看不到会话。
  const readConversation = () =>
    second.query(
      `select c.id, c.metadata_revision, m.role, m.revision, m.reply_to
       from public.ai_conversations c
       join public.ai_messages m on m.conversation_id=c.id
       where c.id=$1 order by m.role desc`,
      [conversationId],
    )

  assert.deepEqual((await readConversation()).rows, [
    {
      id: conversationId,
      metadata_revision: 0,
      role: 'user',
      revision: 0,
      reply_to: null,
    },
    {
      id: conversationId,
      metadata_revision: 0,
      role: 'assistant',
      revision: 0,
      reply_to: question,
    },
  ])

  await second.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [
    other,
  ])

  assert.deepEqual((await readConversation()).rows, [])

  await second.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [
    owner,
  ])

  async function create(input: Upload) {
    await reserve(first, input)

    return finish(first, input)
  }

  const replacement = upload({ target: saved.source })
  const latest = await create(replacement)

  assert.notEqual(saved.versionId, latest.versionId)

  await assert.rejects(
    reserve(first, retry(replacement)),
    /source_version_conflict/,
  )

  const foreign = await create(upload({ ownerId: other }))

  const attachment = await create(
    upload({ conversationId: anotherConversation }),
  )

  const invalid = { code: 'PS422' }

  for (const ref of [
    cite(foreign),
    cite(attachment),
    { ...cite(saved), versionId: attachment.versionId },
    { ...cite(saved), versionId: randomUUID() },
    { ...cite(saved), versionId: 'bad-id' },
    { ...cite(saved), versionId: undefined },
  ]) {
    await assert.rejects(write(submission, [ref, cite(saved)]), invalid)
  }

  // 预检之后、提交之前另一窗口已经开始删除。替换必须等待并重新核实。
  const disappearing = await create(upload())

  await first.query('BEGIN')

  await first.query('select public.begin_delete_archived_source($1,$2,$3)', [
    owner,
    disappearing.source.id,
    disappearing.source.updated_at,
  ])

  await assert.rejects(
    afterCommit(first, secondPid, write(submission, [cite(disappearing)])),
    invalid,
  )

  const previous = await admin.query(
    'select id, revision from public.ai_messages where conversation_id=$1 order by created_at,id',
    [conversationId],
  )

  assert.deepEqual(previous.rows, branch)

  const local = await create(upload({ conversationId }))
  const parts = [cite(saved), cite(local)]
  const replaced = await write(submission, parts)

  assert.equal(replaced.id, submission)
  assert.deepEqual(replaced.parts, parts)
  assert.equal(replaced.replaces_id, question)

  // 原操作的回执不受资料后来删除的影响，但上传重试不能复活资料。
  const paths = await first.query(
    'select public.begin_delete_archived_source($1,$2,$3) as keys',
    [owner, saved.source.id, latest.source.updated_at],
  )

  assert.equal(paths.rows[0].keys.length, 2)

  await admin.query(
    "delete from public.experience_sources where owner_id=$1 and id=$2 and status='deleting'",
    [owner, saved.source.id],
  )

  assert.deepEqual(await write(submission, parts, true), replaced)
  assert.deepEqual(await write(submission, parts), replaced)

  await assert.rejects(write(submission, [cite(local)], true), {
    code: 'PS409',
  })

  await assert.rejects(reserve(first, file, true), /operation_missing/)
}

export async function checkAssistantSources(
  admin: Client,
  options: ClientConfig,
) {
  assert.equal(options.host, '127.0.0.1')
  assert.match(options.database ?? '', /^resume_p0_share_[a-f0-9]+$/)

  assert.equal(
    (await admin.query('select current_database() as name')).rows[0].name,
    options.database,
  )

  await admin.query(`
    CREATE SCHEMA IF NOT EXISTS storage;
    CREATE TABLE IF NOT EXISTS storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    CREATE TABLE IF NOT EXISTS storage.objects(bucket_id text, name text);
  `)

  for (const name of migrations) {
    const path = new URL(
      `../../supabase/migrations/${name}.sql`,
      import.meta.url,
    )

    await admin.query(await readFile(path, 'utf8'))

    // 仅给这两张新表补齐 Supabase 初始读权限，后续迁移仍能收回授权。
    if (name === '20260804000002_add_ai_messages') {
      await admin.query(
        'GRANT SELECT ON public.ai_conversations, public.ai_messages TO authenticated',
      )
    }
  }

  const conversationId = randomUUID()
  const anotherConversation = randomUUID()

  await admin.query(
    'insert into public.ai_conversations(id,user_id) values ($1,$3),($2,$3)',
    [conversationId, anotherConversation, owner],
  )

  const first = new Client(options)
  const second = new Client(options)

  try {
    for (const client of [first, second]) {
      await client.connect()
      await client.query('SET ROLE service_role')
    }

    const secondPid = (await second.query('select pg_backend_pid() as pid'))
      .rows[0].pid

    // 不同文件的首次上传不能因为同一账户排队。相同预约的互斥由 checkUploads 验证。
    await first.query('begin')

    try {
      await reserve(first, upload())
      await second.query("set lock_timeout='500ms'")

      const otherFile = upload()

      await reserve(second, otherFile)
      await finish(second, otherFile)
    } finally {
      await first.query('rollback')
      await second.query('reset lock_timeout')
    }

    const { saved, file } = await checkUploads(
      first,
      second,
      secondPid,
      conversationId,
    )

    await checkRewrite(
      admin,
      first,
      second,
      secondPid,
      conversationId,
      anotherConversation,
      saved,
      file,
    )
  } finally {
    await Promise.allSettled([first.end(), second.end()])
  }
}
