import type { Client } from 'pg'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { owner } from './fixture.ts'

export async function checkProfileProjection(client: Client) {
  await client.query('BEGIN')

  try {
    await client.query(
      'alter table auth.users add column raw_user_meta_data jsonb',
    )

    const initial = { full_name: '初始', avatar_url: '旧头像' }

    for (const migration of [
      '20260807000002_add_profiles',
      '20261223082000_profile_projection',
      '20261229110000_profile_fields',
    ]) {
      if (migration === '20261223082000_profile_projection')
        await client.query(
          'grant select,insert,update,delete on public.profiles to authenticated',
        )

      if (migration === '20261229110000_profile_fields') {
        await client.query(
          'insert into auth.users (id,raw_user_meta_data) values ($1,$2)',
          [owner, { ...initial, full_name: '注册时的名称' }],
        )

        await client.query(
          'update auth.users set raw_user_meta_data=$2 where id=$1',
          [
            owner,
            {
              full_name: initial.full_name,
              gresume_profile_edit: {
                owner,
                field: 'full_name',
                expected: '注册时的名称',
              },
            },
          ],
        )
      }

      const sql = await readFile(
        new URL(
          '../../supabase/migrations/' + migration + '.sql',
          import.meta.url,
        ),
        'utf8',
      )

      await client.query(
        sql.replace(/^begin;\s*/i, '').replace(/commit;\s*$/i, ''),
      )
    }

    const change = (metadata: Record<string, unknown>) =>
      client.query('update auth.users set raw_user_meta_data=$2 where id=$1', [
        owner,
        metadata,
      ])

    const read = async () =>
      (
        await client.query(
          'select p.full_name,p.avatar_url,u.raw_user_meta_data from public.profiles p join auth.users u using(id) where id=$1',
          [owner],
        )
      ).rows[0]

    assert.deepEqual(await read(), { ...initial, raw_user_meta_data: initial })

    // 没有表单编辑标记的认证更新也必须同步，包括旧页面发起的更新和第三方登录。
    const external = {
      full_name: '新名称',
      avatar_url: '新头像',
      provider: 'fixture',
    }

    await change(external)

    assert.deepEqual(await read(), {
      full_name: '新名称',
      avatar_url: '新头像',
      raw_user_meta_data: external,
    })

    const legacy = {
      owner,
      field: 'full_name',
      expected: '新名称',
    }

    await change({
      ...external,
      avatar_url: '旧头像',
      full_name: '旧页面已更新',
      gresume_profile_edit: legacy,
    })

    assert.deepEqual(await read(), {
      full_name: '旧页面已更新',
      avatar_url: external.avatar_url,
      raw_user_meta_data: { ...external, full_name: '旧页面已更新' },
    })

    await client.query('savepoint stale')

    await assert.rejects(
      change({ ...external, gresume_profile_edit: legacy }),
      /profile_changed/,
    )

    await client.query('rollback to savepoint stale')

    await change({ ...external, full_name: '已保存' })

    assert.deepEqual(await read(), {
      full_name: '已保存',
      avatar_url: '新头像',
      raw_user_meta_data: { ...external, full_name: '已保存' },
    })

    await client.query('set local role authenticated')

    await client.query("select set_config('request.jwt.claim.sub',$1,true)", [
      owner,
    ])

    await assert.rejects(
      client.query(
        "update public.profiles set full_name='旧页面的第二次写入' where id=$1",
        [owner],
      ),
      { code: '42501' },
    )
  } finally {
    await client.query('ROLLBACK')
  }
}
