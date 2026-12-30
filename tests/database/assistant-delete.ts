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

    await admin.query('set local role authenticated')

    async function rename(user: string) {
      await admin.query("select set_config('request.jwt.claim.sub',$1,true)", [
        user,
      ])

      return admin.query(
        "update public.ai_conversations set title='已改名' where id=$1 and title='新对话'",
        [id],
      )
    }

    assert.equal((await rename(other)).rowCount, 0)
    assert.equal((await rename(owner)).rowCount, 1)
    assert.equal((await rename(owner)).rowCount, 0)
    await admin.query('reset role')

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
  } finally {
    await admin.query('rollback')
  }
}
