import type { Client } from 'pg'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { owner, other } from './fixture.ts'

export async function checkAssistantDelete(admin: Client) {
  const id = randomUUID()

  await admin.query('begin')

  try {
    await admin.query(
      'insert into public.ai_conversations(id,user_id) values ($1,$2)',
      [id, owner],
    )

    await admin.query(
      "insert into public.ai_messages(user_id,conversation_id,role) values ($1,$2,'user')",
      [owner, id],
    )

    const inspect = async (user: string) => {
      await admin.query("select set_config('request.jwt.claim.sub',$1,true)", [
        user,
      ])

      const { rows } = await admin.query(
        'select public.inspect_ai_conversation_removal($1) as preview',
        [id],
      )

      return rows[0].preview
    }

    assert.equal(await inspect(other), null)

    assert.deepEqual(await inspect(owner), {
      id,
      userId: owner,
      title: '新对话',
      messageCount: 1,
      attachmentCount: 0,
    })

    const renamed = await admin.query(
      "select (public.rename_ai_conversation($1,'新对话','已改名')).metadata_revision as revision",
      [id],
    )

    assert.equal(renamed.rows[0].revision, 1)

    await admin.query(
      "insert into public.ai_messages(user_id,conversation_id,role) values ($1,$2,'assistant')",
      [owner, id],
    )

    await admin.query(
      'delete from public.ai_conversations where id=$1 and user_id=$2',
      [id, owner],
    )

    const { rows } = await admin.query(
      'select id from public.ai_messages where conversation_id=$1',
      [id],
    )

    assert.equal(rows.length, 0)
    assert.equal(await inspect(owner), null)
  } finally {
    await admin.query('rollback')
  }
}
