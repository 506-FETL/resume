import type { ClientConfig } from 'pg'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { Client } from 'pg'
import { checkAssistantDelete } from './assistant-delete.ts'
import { other, owner, waitForLock } from './fixture.ts'

const migrations = [
  '20260804000001_add_ai_conversations',
  '20260804000002_add_ai_messages',
  '20260805000001_add_ai_conversation_search',
  '20260817000003_add_ai_conversation_resume_binding',
  '20261013092227_truncate_ai_messages',
  '20261114123139_assistant_context_checkpoints',
  '20261114123149_experience_sources',
  '20261201010000_experience_model_files',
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
  '20261230030000_experience_upload',
  '20261231013000_experience',
  '20261231014000_model_files',
  '20261230040000_assistant_delete',
  '20261231017000_assistant_messages',
  '20261231040000_experience',
  '20261231050000_retire_context_checkpoints',
]

interface Upload {
  ownerId: string
  operation: string
  objectKey: string
  name: string
  hash: string
  fileSize?: number
  conversationId?: string
  target?: { id: string; current_version_id: string }
}

function upload(fields: Partial<Upload> = {}): Upload {
  return {
    ownerId: owner,
    operation: randomUUID(),
    objectKey: (fields.ownerId ?? owner) + '/' + randomUUID(),
    name: '作品集',
    hash: randomUUID(),

    ...fields,
  }
}

async function save(client: Client, input: Upload) {
  const { rows } = await client.query(
    'select public.save_experience_source($1,$2,$3) as receipt',
    [
      input.ownerId,
      input.operation,
      {
        objectKey: input.objectKey,
        sourceId: input.target?.id,
        expectedVersionId: input.target?.current_version_id,
        name: input.name,
        conversationId: input.conversationId,
        kind: 'file',
        sourceName: input.name,
        contentHash: input.hash,
        text: '',
        textLength: 0,
        blocks: [],
        extractorVersion: 1,
        fileName: '作品集.bin',
        fileMime: 'application/octet-stream',
        fileSize: input.fileSize ?? 8,
      },
    ],
  )

  return rows[0].receipt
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

async function checkUploads(
  first: Client,
  second: Client,
  secondPid: number,
  conversationId: string,
) {
  const file = upload()
  const duplicate = { ...file, objectKey: owner + '/' + randomUUID() }

  await first.query('BEGIN')

  const saved = await save(first, file)
  const replay = await afterCommit(first, secondPid, save(second, duplicate))

  assert.equal(replay.versionId, saved.versionId)
  assert.equal(replay.source.id, saved.source.id)
  assert.equal(replay.unusedObjectKey, duplicate.objectKey)
  assert.equal((await save(first, file)).unusedObjectKey, null)

  await assert.rejects(
    save(first, { ...duplicate, hash: randomUUID() }),
    /operation_conflict/,
  )

  const separate = await save(first, upload({ hash: file.hash }))

  assert.notEqual(separate.source.id, saved.source.id)

  const sameVersion = upload({ target: separate.source, hash: file.hash })
  const reused = await save(first, sameVersion)

  assert.equal(reused.versionId, separate.versionId)
  assert.equal(reused.reused, true)
  assert.equal(reused.unusedObjectKey, sameVersion.objectKey)

  const invalid = upload({ objectKey: owner + '/invalid' })

  await assert.rejects(
    save(first, { ...invalid, objectKey: '' }),
    /operation_conflict/,
  )

  await assert.rejects(save(first, { ...invalid, fileSize: -1 }), {
    code: '23514',
  })

  await save(first, invalid)

  await assert.rejects(
    save(first, upload({ target: saved.source, ownerId: other })),
    /source_not_found/,
  )

  await assert.rejects(
    save(first, upload({ target: saved.source, conversationId })),
    /source_scope_mismatch/,
  )

  await assert.rejects(
    save(first, upload({ ownerId: other, conversationId })),
    /target_not_found/,
  )

  // 文字换版与改名一起提交，不上传原件。正文块写入失败时版本和名称一起回滚。
  const paste = async (end: number) => {
    const { rows } = await first.query(
      'select public.save_experience_source($1,$2,$3) as receipt',
      [
        owner,
        randomUUID(),
        {
          sourceId: reused.source.id,
          expectedVersionId: reused.versionId,
          rename: true,
          name: '项目经历',
          sourceName: '项目经历',
          kind: 'paste',
          contentHash: randomUUID(),
          extractorVersion: 1,
          text: '经历',
          textLength: 2,
          blocks: [{ id: 'first', start: 0, end, text: '经历' }],
        },
      ],
    )

    return rows[0].receipt
  }

  await assert.rejects(paste(0), { code: '23514' })

  const changed = await paste(2)

  assert.equal(changed.source.name, '项目经历')
  assert.equal(changed.source.preview_text, '经历')
  assert.notEqual(changed.versionId, reused.versionId)

  return { saved, file }
}

interface SourceReceipt {
  source: { id: string; current_version_id: string }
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
    { id: answer, revision: 1 },
  ]

  await second.query('SET ROLE authenticated')

  await second.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [
    owner,
  ])

  async function write(id: string, parts: unknown[], last = answer) {
    const { rows } = await second.query(
      'select public.write_ai_message($1,$2,$3,$4,$5,$6,$7,$8) as result',
      [
        conversationId,
        id,
        id === answer ? 'assistant' : 'user',
        JSON.stringify(parts),
        id === answer ? question : null,
        id === submission ? question : null,
        id === submission ? last : null,
        null,
      ],
    )

    return rows[0].result.message
  }

  const start = randomUUID()

  const send = (parts: string) =>
    second.query(
      "select public.write_ai_message(null,$1,'user',$2,null,null,null,'首条消息') as result",
      [start, parts],
    )

  await assert.rejects(send('[]'))

  assert.equal(
    (
      await admin.query('select from public.ai_conversations where id=$1', [
        start,
      ])
    ).rowCount,
    0,
  )

  const initial = (await send('[{"type":"text","text":"你好"}]')).rows[0].result

  assert.equal(initial.conversation.title, '首条消息')
  assert.equal(initial.message.conversation_id, initial.conversation.id)

  assert.deepEqual(
    (await send('[{"type":"text","text":"你好"}]')).rows[0].result,
    initial,
  )

  await write(question, [{ type: 'text', text: '原提问' }])
  await write(answer, [{ type: 'text', text: '原回答' }])

  await assert.rejects(
    write(submission, [{ type: 'text', text: '过期提问' }], question),
    { code: 'PS409' },
  )

  assert.equal(
    (
      await admin.query(
        "select to_regclass('public.ai_context_checkpoints') as cache",
      )
    ).rows[0].cache,
    null,
  )

  const edit = (id: string) =>
    second.query(
      `update public.ai_messages set parts='[{"type":"text","text":"已编辑"}]',revision=1 where id=$1 and revision=0`,
      [id],
    )

  assert.equal((await edit(question)).rowCount, 0)
  assert.equal((await edit(answer)).rowCount, 1)
  assert.equal((await edit(answer)).rowCount, 0)

  // 用对话列表与消息页的真实投影读取，并验证另一个账号看不到会话。
  const readConversation = () =>
    second.query(
      `select c.id, m.role, m.revision, m.reply_to
       from public.ai_conversations c
       join public.ai_messages m on m.conversation_id=c.id
       where c.id=$1 order by m.role desc`,
      [conversationId],
    )

  assert.deepEqual((await readConversation()).rows, [
    {
      id: conversationId,
      role: 'user',
      revision: 0,
      reply_to: null,
    },
    {
      id: conversationId,
      role: 'assistant',
      revision: 1,
      reply_to: question,
    },
  ])

  await second.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [
    other,
  ])

  assert.deepEqual((await readConversation()).rows, [])

  await assert.rejects(write(randomUUID(), [{ type: 'text', text: '越权' }]), {
    code: '42501',
  })

  await second.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [
    owner,
  ])

  async function create(input: Upload) {
    return save(first, input)
  }

  const change = (sourceId: string, versionId: string | null) =>
    first.query(
      "select public.change_experience_source_relations($1,'conversation',$2,$3) as links",
      [owner, conversationId, JSON.stringify([{ sourceId, versionId }])],
    )

  assert.equal(
    (await change(saved.source.id, saved.versionId)).rows[0].links.length,
    1,
  )

  assert.equal(
    (await change(saved.source.id, saved.versionId)).rows[0].links.length,
    1,
  )

  assert.equal((await change(saved.source.id, null)).rows[0].links.length, 0)

  await assert.rejects(
    change(saved.source.id, randomUUID()),
    /source_not_found/,
  )

  const replacement = upload({ target: saved.source })
  const latest = await create(replacement)

  assert.notEqual(saved.versionId, latest.versionId)

  await assert.rejects(
    create(upload({ target: saved.source })),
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

  // 原操作的回执不受资料后来删除的影响，但上传重试不能复活资料。
  await assert.rejects(
    first.query('select public.begin_delete_experience_source($1,$2,null,$3)', [
      owner,
      saved.source.id,
      saved.versionId,
    ]),
    /source_changed/,
  )

  const paths = await first.query(
    'select public.begin_delete_experience_source($1,$2,null,$3) as keys',
    [owner, saved.source.id, latest.versionId],
  )

  assert.equal(paths.rows[0].keys.length, 2)

  await admin.query(
    "delete from public.experience_sources where owner_id=$1 and id=$2 and status='deleting'",
    [owner, saved.source.id],
  )

  assert.deepEqual(await write(submission, parts), replaced)

  assert.equal(
    (
      await admin.query(
        'select 1 from public.experience_sources where creation_operation_id=$1',
        [file.operation],
      )
    ).rowCount,
    0,
  )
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

  const completed = upload()
  let beforeUpgrade: SourceReceipt | undefined
  const abandoned = randomUUID()
  const oldPath = owner + '/' + randomUUID()

  for (const name of migrations) {
    if (name === '20261231040000_experience') {
      beforeUpgrade = await save(admin, completed)
    }

    if (name === '20261230030000_experience_upload') {
      await admin.query(
        `insert into public.experience_sources(id,owner_id,name,kind,status)
         values ($1,$2,'未完成的旧上传','file','uploading')`,
        [abandoned, owner],
      )

      await admin.query(
        `insert into public.experience_source_operations(owner_id,operation_id,source_id,version_id,request_hash,object_key)
         values($1,$2,$3,$4,'old-upload',$5)`,
        [owner, randomUUID(), abandoned, randomUUID(), oldPath],
      )
    }

    const path = new URL(
      `../../supabase/migrations/${name}.sql`,
      import.meta.url,
    )

    await admin.query(await readFile(path, 'utf8'))

    // 仅给这两张新表补齐 Supabase 初始读权限，后续迁移仍能收回授权。
    if (name === '20260804000002_add_ai_messages') {
      await admin.query(
        'GRANT SELECT ON public.ai_conversations, public.ai_messages TO authenticated; GRANT SELECT ON public.ai_conversations TO service_role',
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

    // 升级前已写入但回包丢失，重试仍指向原资料和原件。
    const replay = await save(first, completed)

    assert.equal(replay.source.id, beforeUpgrade?.source.id)
    assert.equal(replay.versionId, beforeUpgrade?.versionId)
    assert.equal(replay.unusedObjectKey, null)
    assert.equal(replay.source.legacy_object_keys, null)

    // 旧预约保留原件清理路径，不能再阻止用户删除未完成的资料。
    const legacy = await first.query(
      `select status,public.begin_delete_experience_source(owner_id,id,null,current_version_id) as paths
       from public.experience_sources where id=$1`,
      [abandoned],
    )

    assert.deepEqual(legacy.rows, [
      { status: 'upload-failed', paths: [oldPath] },
    ])

    // 不同文件的首次上传不能因为同一账户排队。
    await first.query('begin')

    try {
      await save(first, upload())
      await second.query("set lock_timeout='500ms'")

      await save(second, upload())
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

    // 列表与搜索共用 RLS，搜索词按字面量匹配，切到空页也保留总数。
    const name = '经历%_Project'
    const match = await save(first, upload({ name }))

    await save(first, upload({ name, ownerId: other }))
    await save(first, upload({ name, conversationId }))
    await save(first, upload({ name: '经历ABProject' }))
    await admin.query('SET ROLE authenticated')

    try {
      await admin.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [
        owner,
      ])

      const search = async (offset: number, kind: string | null) =>
        (
          await admin.query(
            'select * from public.list_experience_sources($1,$2,$3)',
            ['%_project', kind, offset],
          )
        ).rows[0]

      const { items, total } = await search(0, null)

      assert.equal(Number(total), 1)
      assert.equal(items[0].id, match.source.id)
      assert.equal(items[0].currentVersionId, match.versionId)
      assert.equal('objectKey' in items[0], false)
      assert.deepEqual(await search(10, 'files'), { items: [], total: '1' })
      assert.deepEqual(await search(0, 'paste'), { items: [], total: '0' })

      await assert.rejects(
        admin.query('select legacy_object_keys from public.experience_sources'),
        { code: '42501' },
      )
    } finally {
      await admin.query('RESET ROLE')
      await admin.query('RESET "request.jwt.claim.sub"')
    }

    await checkRewrite(
      admin,
      first,
      second,
      conversationId,
      anotherConversation,
      saved,
      file,
    )

    await checkAssistantDelete(admin)
  } finally {
    await Promise.allSettled([first.end(), second.end()])
  }
}
