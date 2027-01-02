import {
  copyFileSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  rmSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import pg from 'pg'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { inspectPending } from './migration-policy.mjs'
import { migrationFiles, upgradeBase } from './migrations.mjs'
import { businessProjections, verifyResume } from './verify-http.mjs'

async function rehearse(files, count) {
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

  const copy = (items) => {
    for (const file of items)
      copyFileSync('supabase/migrations/' + file, join(dir, file))
  }

  const cli = (...args) => {
    const { PATH, HOME, DOCKER_HOST } = process.env

    execFileSync('supabase', args, {
      cwd: root,
      env: { PATH, HOME, DOCKER_HOST, CI: 'true' },
      stdio: ['ignore', 'ignore', 'inherit'],
    })
  }

  const ledgerQuery =
    'select version,name from supabase_migrations.schema_migrations order by version'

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
    process.stdout.write('启动隔离数据库并重建基线\n')
    cli('db', 'start')
    await client.connect()

    const existing = await client.query(ledgerQuery)

    assert(existing.rows.length === count, 'Git 基线重建失败')
    await client.query('insert into auth.users(id) values ($1)', [user])

    await client.query(
      "insert into public.resume_config(user_id,resume_id,display_name,template_binding) values ($1,$2,'upgrade sample',$3)",
      [
        user,
        resume,
        { source: 'official', templateId: 'default', templateVersion: 3 },
      ],
    )

    const interrupted = files
      .slice(count)
      .includes('20261231061500_derived_resumes.sql')

    if (interrupted) {
      await client.query(
        "select set_config('request.jwt.claim.sub',$1,false)",
        [user],
      )

      await client.query(
        `insert into public.resume_config(user_id,display_name,parent_resume_id,derived_status)
         values ($1,'interrupted',$2,'generating'), ($1,'completed',$2,'ready')`,
        [user, resume],
      )
    }

    const retireLegacy = files
      .slice(count)
      .includes('20261230130000_retire_unused.sql')

    if (retireLegacy) {
      await client.query(
        "insert into public.ai_usage_logs(user_id,action,cost) values($1,'upgrade',2)",
        [user],
      )

      await client.query(
        "insert into public.resume_templates(user_id,family_id,name,manifest) values($1,'upgrade','旧模板','{}')",
        [user],
      )

      await client.query(
        `with scope as (
          insert into public.resume_comment_scopes(kind,owner_user_id,resume_id,version_id,anchor_document,document_hash,projection_reference_date)
          select 'version',user_id,resume_id,current_version_id,'{"nodes":[]}',repeat('a',64),current_date
          from public.resume_config where resume_id=$1 returning id,version_id
        )
        insert into public.resume_comment_scope_version_migrations(legacy_scope_id,version_id,canonical_scope_id)
        select id,version_id,id from scope`,
        [resume],
      )
    }

    copy(files.slice(count))
    process.stdout.write('在隔离库执行待发布的迁移\n')
    cli('db', 'push', '--skip-vault', '--yes')
    process.stdout.write('验证隔离库的迁移结果和权限\n')
    await client.query('begin')

    await client.query("select set_config('request.jwt.claim.sub',$1,true)", [
      user,
    ])

    await client.query(
      `insert into public.resume_config_versions
        (user_id,resume_id,version_name,snapshot,status,projection_reference_date)
       values ($1,$2,'发布验收','{}','frozen',current_date)`,
      [user, resume],
    )

    await client.query(
      readFileSync(new URL('./seed-smoke-share.sql', import.meta.url), 'utf8'),
    )

    await client.query('set local role authenticated')

    const sample = await client.query(
      'select display_name from public.resume_config where resume_id=$1',
      [resume],
    )

    assert(
      sample.rows[0]?.display_name === 'upgrade sample',
      '升级后旧数据不可读',
    )

    const cards = await client.query(
      "select card from public.get_share_management_cards('',array[$1::uuid],'all',1) card",
      [resume],
    )

    if (interrupted) {
      const variants = await client.query(
        'select derived_status from public.resume_config where parent_resume_id=$1 order by display_name',
        [resume],
      )

      assert.deepEqual(variants.rows, [
        { derived_status: 'ready' },
        { derived_status: 'failed' },
      ])
    }

    const history = await client.query(
      "select public.list_history_version_page($1,'','all',false,false,0) as page",
      [resume],
    )

    verifyResume(
      resume,
      cards.rows.map(({ card }) => card),
      history.rows[0].page,
    )

    await client.query(
      'select public.get_workspace_job_summary($1,current_date,now(),current_date),public.get_tracker_job_counts(current_date,now())',
      [user],
    )

    await client.query(
      "select * from public.list_experience_sources('',null,0)",
    )

    for (const [table, fields] of Object.entries(businessProjections))
      await client.query(
        'select ' + fields + ' from public.' + table + ' limit 0',
      )

    await client.query(
      'select id, created_at from public.get_tracker_job_page(false,true,1)',
    )

    if (retireLegacy) {
      const lookup = `select name,cost from public.resume_templates join public.ai_usage_logs using(user_id)
        where family_id='upgrade' and action='upgrade'`

      assert.deepEqual(
        (await client.query(lookup)).rows,
        [{ name: '旧模板', cost: 2 }],
        '本人应能读取原模板和用量',
      )

      await client.query("select set_config('request.jwt.claim.sub',$1,true)", [
        randomUUID(),
      ])

      assert.equal(
        (
          await client.query(
            'select count(*)::int as total from public.resume_templates',
          )
        ).rows[0].total,
        0,
        '不能读取其他账号的旧模板',
      )

      assert.equal(
        (
          await client.query(
            'select count(*)::int as total from public.ai_usage_logs',
          )
        ).rows[0].total,
        0,
        '不能读取其他账号的用量',
      )

      await client.query("select set_config('request.jwt.claim.sub',$1,true)", [
        user,
      ])
    }

    await client.query('reset role')

    if (retireLegacy) {
      const mapping = await client.query(
        `select legacy_scope_id=canonical_scope_id as retained,
        has_table_privilege('authenticated','public.resume_comment_scope_version_migrations','select') as exposed
        from public.resume_comment_scope_version_migrations`,
      )

      assert.deepEqual(
        mapping.rows,
        [{ retained: true, exposed: false }],
        '旧评论映射必须保留且不能被用户直接读取',
      )
    } else {
      const legacy = await client.query(
        `select name from unnest(array['ai_usage_logs','resume_templates','resume_comment_scope_version_migrations']) as name
        where to_regclass('public.'||name) is not null`,
      )

      assert.deepEqual(legacy.rows, [], '重建时应清除空的旧表')
    }

    await client.query(
      readFileSync(new URL('./verify-upgrade.sql', import.meta.url), 'utf8'),
    )

    await client.query('rollback')

    const { rows } = await client.query(ledgerQuery)

    assert.deepEqual(
      rows.map((row) => row.version + '_' + row.name + '.sql'),
      files,
      '重建结果与仓库不一致',
    )
  } finally {
    await client.end()

    try {
      process.stdout.write('停止隔离数据库\n')
      cli('stop', '--no-backup')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  }
}

if (import.meta.main) {
  const files = migrationFiles()
  const count = upgradeBase(process.env.MIGRATION_BASE, files)

  const pending = files.slice(count)
  const { maintenance, digest } = inspectPending(pending)

  if (maintenance.length) {
    process.stdout.write('需要维护窗口的迁移 ' + maintenance.join(', ') + '\n')
    process.stdout.write('待执行清单摘要 ' + digest + '\n')
  }

  process.stdout.write('从空库重放全部迁移\n')
  await rehearse(files, files.length)

  if (count < files.length) {
    process.stdout.write(
      '验证旧数据升级，新增迁移 ' + (files.length - count) + '\n',
    )

    await rehearse(files, count)
  }
}
