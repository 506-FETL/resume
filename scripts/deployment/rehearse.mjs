import {
  copyFileSync,
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  rmSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import pg from 'pg'
import { databaseFiles, requireState, ledgerDigest } from './gates.mjs'
import { command, ledgerQuery } from './supabase.mjs'
import { progress } from './watch.mjs'

// 只在一次性 Linux runner 运行，使用新生成的工作目录、端口和项目 ID。
export async function rehearse(base) {
  requireState(
    process.env.GITHUB_ACTIONS === 'true' &&
      process.env.RUNNER_ENVIRONMENT === 'github-hosted',
    '完整升级演练仅允许托管的隔离 runner',
  )

  const root = mkdtempSync(join(tmpdir(), 'gresume-migrations-'))
  const id = 'gresume-' + randomUUID()
  const dir = join(root, 'supabase/migrations')

  mkdirSync(dir, { recursive: true })

  writeFileSync(
    join(root, 'supabase/config.toml'),
    'project_id = "' +
      id +
      '"\n[db]\nport = 55483\nmajor_version = 17\n[db.seed]\nenabled = false\n',
  )

  const files = databaseFiles()
  const count = base?.count ?? files.length

  if (base)
    requireState(
      ledgerDigest(files.slice(0, count)) === base.files,
      '不能按旧版完整重建生产结构',
    )

  const copy = (items) => {
    for (const { file } of items)
      copyFileSync('supabase/migrations/' + file, join(dir, file))
  }

  const cli = (...args) => command('supabase', args, {}, root)

  const client = new pg.Client({
    host: '127.0.0.1',
    port: 55483,
    user: 'postgres',
    password: 'postgres',
    database: 'postgres',
    connectionTimeoutMillis: 10000,
  })

  const user = randomUUID(),
    resume = randomUUID()

  try {
    copy(files.slice(0, count))
    progress('启动隔离数据库并重建基线', 'long')
    cli('db', 'start')
    await client.connect()

    const existing = await client.query(ledgerQuery)

    requireState(existing.rows.length === count, '生产基线重建失败')
    await client.query('insert into auth.users(id) values ($1)', [user])

    await client.query(
      "insert into public.resume_config(user_id,resume_id,display_name,template_binding) values ($1,$2,'upgrade sample',$3)",
      [
        user,
        resume,
        { source: 'official', templateId: 'default', templateVersion: 3 },
      ],
    )

    copy(files.slice(count))
    progress('在隔离库执行待发布的迁移', 'long')
    cli('db', 'push', '--skip-vault', '--yes')
    progress('验证隔离库的迁移结果和权限')
    await client.query('begin')

    await client.query("select set_config('request.jwt.claim.sub',$1,true)", [
      user,
    ])

    await client.query('set local role authenticated')

    const sample = await client.query(
      'select display_name from public.resume_config where resume_id=$1',
      [resume],
    )

    requireState(
      sample.rows[0]?.display_name === 'upgrade sample',
      '升级后旧数据不可读',
    )

    await client.query('select * from public.pending_resume_restores($1)', [
      resume,
    ])

    await client.query(
      "select * from public.get_share_management_cards('',array[$1::uuid],'all',1)",
      [resume],
    )

    await client.query(
      "select public.list_history_version_page($1,'','all',false,false,0)",
      [resume],
    )

    await client.query(
      'select metadata_revision from public.ai_conversations limit 1',
    )

    await client.query('select revision from public.ai_messages limit 1')
    await client.query('select board_rank from public.company limit 1')
    await client.query('rollback')

    const { rows } = await client.query(ledgerQuery)

    requireState(
      rows.length === files.length &&
        rows.every(
          (row, i) =>
            row.version === files[i].version &&
            row.name === files[i].name &&
            row.digest,
        ),
      '重建结果与仓库不一致',
    )

    return { rows }
  } finally {
    await client.end()

    try {
      progress('停止隔离数据库')
      cli('stop', '--no-backup')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  }
}

if (import.meta.main) await rehearse()
