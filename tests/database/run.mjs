import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { Client } from 'pg'
import { fontBucket } from '../../scripts/fonts/storage.mjs'
import { checkProfileProjection } from './profile-projection.ts'
import { checkAtsProgress } from './ats-progress.ts'
import { checkSubmissionSource } from './tracker-submissions.ts'
import { checkSave } from './save-resume-document.ts'
import { checkPublication } from './share-invariants.ts'
import { checkTemplatePromotion } from './template-promotion.ts'

const migrations = [
  '20260220021550_create_resume_config',
  '20260220021702_create_ats',
  '20260220021731_automerge_documents',
  '20260220021810_company',
  '20260321000100_create_resume_config_versions',
  '20260328090000_add_resume_appearance_to_resume_config',
  '20260408130000_create_resume_templates',
  '20260409093000_add_template_binding_to_resume_config',
  '20260528000001_add_resume_variant_columns',
  '20260811000002_add_resume_shares',
  '20260812000001_add_resume_share_version_source',
  '20260813000001_add_resume_share_releases',
  '20260816072828_harden_base_table_rls',
  '20261113123136_compact_automerge_snapshot',
]

const authSchema = `
  CREATE SCHEMA extensions;
  CREATE SCHEMA auth;
  CREATE TABLE auth.users (id uuid PRIMARY KEY);
  CREATE FUNCTION auth.uid() RETURNS uuid STABLE LANGUAGE sql AS $$
    SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  GRANT USAGE ON SCHEMA auth, extensions TO anon, authenticated, service_role;
`

const shareMigrations = [
  '20260810000001_add_version_job_link',
  '20260813000002_add_resume_comments',
  '20260813000003_add_resume_comment_api_transactions',
  '20260814000001_add_version_centric_resume_comments',
  '20260814000002_ensure_comment_collaboration_and_active_version',
  '20260815000001_fix_resume_share_public_snapshot',
  '20260815164604_grant_resume_share_allow_comments_insert',
  '20261024024424_live_current_resume_shares',
  '20261026112753_phase_three_share_purposes',
  '20261026122646_phase_three_share_column_permissions',
  '20261102065625_create_resume_share_release_transaction',
  '20261217063123_allow_history_for_review_and_showcase',
  '20261217110000_independent_share_comments',
]

/** @param {Client} admin */
async function installCollaboration(admin) {
  await admin.query(authRole)

  await admin.query(`
  CREATE TABLE public.profiles (id uuid PRIMARY KEY, full_name text, avatar_url text);
  CREATE SCHEMA realtime;
  CREATE TABLE realtime.messages(topic text, extension text, event text, payload jsonb, private boolean);
  ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY;
  CREATE POLICY broad ON realtime.messages FOR ALL USING(true) WITH CHECK(true);
  GRANT USAGE ON SCHEMA realtime TO authenticated,anon;
  GRANT SELECT,INSERT ON realtime.messages TO authenticated,anon;
  CREATE FUNCTION realtime.topic() RETURNS text LANGUAGE sql AS $$SELECT current_setting('p0.topic',true)$$;
  CREATE FUNCTION realtime.send(jsonb,text,text,boolean) RETURNS void LANGUAGE sql AS $$
    INSERT INTO realtime.messages VALUES($3,'broadcast',$2,$1,$4)
  $$;
`)

  await applyInTransaction(
    admin,
    [
      ...shareMigrations,
      '20260814060000_optimize_resume_comment_bootstrap',
      '20260815170650_add_resume_comment_thread_read_states',
      '20260818051900_add_comment_collaboration_member_lease',
      '20260822075237_optimize_resume_comment_mutations',
      '20261013092216_secure_automerge_collaboration_transport',
      '20261102082516_request_path_performance',
      '20261104122353_batch_automerge_sync_messages',
      '20261223101000_comment_contracts',
      '20261229030000_yjs_inbox',
    ].sort(),
  )

  await admin.query(`
    insert into auth.users(id) values ('00000000-0000-4000-8000-000000000898');
    insert into public.resume_config(user_id,resume_id) values ('00000000-0000-4000-8000-000000000898',gen_random_uuid());
    insert into public.resume_comment_scopes(kind,owner_user_id,resume_id,anchor_document,document_hash,projection_reference_date)
      select 'working',user_id,resume_id,'{"nodes":[]}',repeat('a',64),current_date from public.resume_config
      where user_id='00000000-0000-4000-8000-000000000898';
    insert into public.resume_comment_collaboration_sessions(session_id,resume_id,scope_id,owner_user_id,expires_at)
      select 'upgrade-editor-session',resume_id,id,owner_user_id,now()+interval '1 hour'
      from public.resume_comment_scopes where owner_user_id='00000000-0000-4000-8000-000000000898';
    savepoint active_session;
  `)

  const upgrade = () =>
    applyInTransaction(admin, ['20261230020000_collaboration'])

  await assert.rejects(upgrade(), {
    code: '55006',
    message: 'active_collaboration_sessions',
  })

  await admin.query(`
    rollback to savepoint active_session;
    update public.resume_comment_collaboration_sessions
      set protocol_version=1, created_at=now()-interval '1 day', expires_at=now()-interval '1 hour'
      where session_id='upgrade-editor-session';
  `)

  await upgrade()

  await applyInTransaction(admin, [
    '20261230070000_yjs_peer_priority',
    '20261230080000_comment_mutations',
    '20261231002000_comment_writes',
    '20261231018000_editor_transport',
  ])

  await admin.query(`
    do $$
    declare
      author uuid := '00000000-0000-4000-8000-000000000898';
      version_scope uuid;
    begin
      select public.ensure_resume_version_comment_scope(author,current_version_id,
        '{"nodes":[{"nodeKey":"summary","text":"简介","blocks":[{"ordinal":0,"startGraphemeOffset":0,"endGraphemeOffset":2}]}]}',
        repeat('a',64), current_date, 1) into version_scope from public.resume_config where user_id=author;
      perform public.execute_resume_comment_mutation_v1('create_thread',version_scope,'user',author,'user:'||author,author,
        jsonb_build_object('documentHash',repeat('a',64),'body','升级前创建',
          'anchor',jsonb_build_object('nodeKey','summary','exactQuote','简介','blockOrdinal',0,
            'startGraphemeOffset',0,'endGraphemeOffset',2,'createdAtContentHash',repeat('a',64))),'local');
    end;
    $$;
  `)

  await applyInTransaction(admin, [
    '20261231030000_comment_actions',
    '20261231031000_collab_room',
    '20261231031500_comment_projection',
    '20270101110000_comment_access',
    '20270101120000_comment_sequence',
    '20270101140000_tracker_retry_comment_access',
  ])

  const replay = await admin.query(`
    select public.execute_resume_comment_mutation_v1('create_thread',id,'user',owner_user_id,
      'user:'||owner_user_id,owner_user_id,'{}','local') as result
      from public.resume_comment_scopes where kind='version'
      and owner_user_id='00000000-0000-4000-8000-000000000898'
  `)

  assert.equal(replay.rows.length, 1)
  assert.equal(replay.rows[0].result.replayed, true)
  assert.equal(replay.rows[0].result.data.eventSeq, 1)

  const legacy = await admin.query(`
    select revoked_at is not null as ended from public.resume_comment_collaboration_sessions
    where session_id='upgrade-editor-session'
  `)

  assert.deepEqual(legacy.rows, [{ ended: true }])
}

const publicationMigrations = [
  '20261223030000_share_password_intent',
  '20261223030100_freeze_share_version',
]

const shareSettingsMigrations = [
  '20261125114300_share_management_paging',
  '20261126075600_share_management_cards',
  '20261223040000_share_creation_checkpoints',
  '20261223050000_share_settings_revision',
  '20261223104000_legacy_password_intent',
]

const authRole = `
  CREATE FUNCTION auth.role() RETURNS text STABLE LANGUAGE sql AS $$
    SELECT current_user::text
  $$
`

function connectionOptions() {
  const url = URL.parse(process.env.P0_DATABASE_URL ?? '')

  assert(
    url &&
      ['postgres:', 'postgresql:'].includes(url.protocol) &&
      ['127.0.0.1', 'localhost'].includes(url.hostname) &&
      url.pathname === '/resume_p0' &&
      !url.search &&
      !url.hash,
    'P0_DATABASE_URL 只接受本机专用 PostgreSQL 测试库 resume_p0，不允许附加参数',
  )

  return {
    host: '127.0.0.1',
    database: 'resume_p0',
    port: Number(url.port || 5432),
    user: decodeURIComponent(url.username) || 'postgres',
    password: decodeURIComponent(url.password),
    connectionTimeoutMillis: 5000,
    statement_timeout: 10000,
  }
}

// 部分迁移自带事务，隔离场景必须连同断言一起回滚。
/**
 * @param {Client} admin
 * @param {string[]} names
 */
async function applyInTransaction(admin, names) {
  for (const name of names) {
    const file = new URL(
      '../../supabase/migrations/' + name + '.sql',
      import.meta.url,
    )

    const sql = await readFile(file, 'utf8')

    await admin.query(sql.replace(/^begin;([\s\S]*)commit;\s*$/i, '$1'))
  }
}

test('PostgreSQL 简历保存与分享事务', async (t) => {
  const options = connectionOptions()
  const admin = new Client(options)

  await admin.connect()

  try {
    const { rows } = await admin.query(`
      SELECT current_database() AS db,
             NOT EXISTS (
               SELECT FROM pg_catalog.pg_tables
               WHERE schemaname NOT IN ('pg_catalog', 'information_schema')
             ) AS empty,
             to_regprocedure('auth.p0_fail_write()') IS NOT NULL AS prepared
    `)

    assert.equal(rows[0].db, 'resume_p0')

    assert(
      rows[0].empty || rows[0].prepared,
      '首次运行需要专用空库，已拒绝在现有数据库中执行迁移',
    )

    const files = rows[0].prepared ? [] : migrations

    await admin.query('BEGIN')

    if (rows[0].prepared) {
      // 只在本测试创建的库中重装当前迁移，重跑时不清空任何表。
      await admin.query(`
        DROP FUNCTION IF EXISTS public.save_resume_document(
          uuid, uuid, jsonb, jsonb, text[], timestamptz
        )
      `)
    } else {
      await admin.query(`
        CREATE ROLE anon;
        CREATE ROLE authenticated;
        CREATE ROLE service_role BYPASSRLS;
        ${authSchema}
      `)
    }

    for (const name of [...files, '20261214010000_save_resume_document']) {
      const file = new URL(
        `../../supabase/migrations/${name}.sql`,
        import.meta.url,
      )

      await admin.query(await readFile(file, 'utf8'))
    }

    await applyInTransaction(admin, [
      '20261231003000_document_write',
      '20261231061000_resume_save',
    ])

    // 在实际写入之后注入异常，让 PostgreSQL 自行回滚整个 RPC。
    if (!rows[0].prepared) {
      await admin.query(`
        CREATE FUNCTION auth.p0_fail_write() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF current_setting('p0.fail_on', true) = TG_TABLE_NAME THEN
            RAISE EXCEPTION 'P0 %', TG_TABLE_NAME;
          END IF;
          RETURN NEW;
        END
        $$;
        CREATE TRIGGER p0_fail AFTER INSERT OR UPDATE ON public.resume_config
          FOR EACH ROW EXECUTE FUNCTION auth.p0_fail_write();
        CREATE TRIGGER p0_fail AFTER INSERT OR UPDATE ON public.automerge_documents
          FOR EACH ROW EXECUTE FUNCTION auth.p0_fail_write();
      `)
    }

    await admin.query('COMMIT')
    await checkSave(t, admin, options)

    await t.test(
      '个人 AI 连接只读自己的摘要，改密钥与清理在同一事务内',
      async () => {
        await admin.query('BEGIN')

        try {
          await admin.query(
            await readFile(
              new URL('./ai-connections.sql', import.meta.url),
              'utf8',
            ),
          )

          await applyInTransaction(admin, ['20270102065604_ai_connections'])

          await admin.query(
            await readFile(
              new URL('./ai-connections-check.sql', import.meta.url),
              'utf8',
            ),
          )
        } finally {
          await admin.query('ROLLBACK')
        }
      },
    )

    await t.test('旧派生任务标为失败，父稿删除保留副本且不可转挂', async () => {
      await admin.query('begin')

      try {
        await applyInTransaction(admin, ['20261223073000_resume_derivation'])

        await admin.query(`
          insert into auth.users(id) values(gen_random_uuid()) returning set_config('request.jwt.claim.sub',id::text,true);
          insert into public.resume_config(user_id,resume_id) values(auth.uid(),auth.uid());
          insert into public.resume_config(user_id,parent_resume_id,derived_status,display_name)
            values(auth.uid(),auth.uid(),'generating','旧派生');
        `)

        await applyInTransaction(admin, [
          '20261231020000_finish_interrupted_variants',
          '20261231061500_derived_resumes',
        ])

        await admin.query(`do $test$
        begin
          assert public.get_resume_library_counts(auth.uid())->>'pending' = '1';
          assert public.search_resume_library_counts(auth.uid(),'旧派生')->>'pending'='1';
          begin
            insert into public.resume_config(user_id,parent_resume_id,derived_status)
              values(auth.uid(),auth.uid(),'generating');
            raise exception '仍允许创建生成中副本';
          exception when check_violation then null; end;
          delete from public.resume_config where resume_id=auth.uid();
          assert (select parent_resume_id is null and derived_status='failed'
            from public.resume_config where user_id=auth.uid());
          begin
            update public.resume_config set parent_resume_id=gen_random_uuid() where user_id=auth.uid();
            raise exception '允许转挂';
          exception when raise_exception then assert sqlerrm='variant_parent_changed'; end;
        end $test$;`)
      } finally {
        await admin.query('rollback')
      }
    })

    await t.test(
      '迁移只补齐云端旧稿的无效模板，保留原修订和绑定的历史版本',
      async () => {
        await admin.query('BEGIN')

        try {
          const original = {
            source: 'official',
            templateId: 'classic',
            templateVersion: 3,
          }

          const target = {
            source: 'official',
            templateId: 'default',
            templateVersion: 7,
          }

          await admin.query(`
          CREATE TABLE public.official_resume_template_catalog(template_id text PRIMARY KEY,current_version int,listed boolean);
          INSERT INTO public.official_resume_template_catalog VALUES ('default',7,true);
        `)

          const {
            rows: [{ id }],
          } = await admin.query(
            'INSERT INTO auth.users VALUES (gen_random_uuid()) RETURNING id',
          )

          await admin.query(
            `
          INSERT INTO public.resume_config(user_id,updated_at,template_binding)
          SELECT $1, '2026-01-01', binding FROM (VALUES(null::jsonb),('{}'),($2)) v(binding)
        `,
            [id, original],
          )

          await applyInTransaction(admin, [
            '20261231019000_resume_template_binding',
          ])

          const { rows } = await admin.query(
            `SELECT template_binding,updated_at='2026-01-01' AS unchanged FROM public.resume_config WHERE user_id=$1 ORDER BY id`,
            [id],
          )

          assert.deepEqual(
            rows.map((row) => row.template_binding),
            [target, target, original],
          )

          assert(rows.every((row) => row.unchanged))
        } finally {
          await admin.query('ROLLBACK')
        }
      },
    )

    await t.test('先升级账号投影，兼容旧认证更新并防止重复写入', () =>
      checkProfileProjection(admin),
    )

    await t.test(
      '正文和报告联合提交，锁超时整笔回滚，采纳后结束旧会话',
      async () => {
        await admin.query('BEGIN')

        try {
          await admin.query(authRole)

          await applyInTransaction(admin, [
            ...shareMigrations,
            '20261223072000_restore_resume_version',
            '20261223083000_ats_report_progress',
            '20261223093000_ats_progress_receipts',
            '20261223102000_ats_adoption',
          ])

          await applyInTransaction(admin, ['20261229010000_resume_yjs_states'])
          await admin.query('savepoint old_editor')

          await admin.query(`
            insert into auth.users(id) values ('00000000-0000-4000-8000-000000000899');
            select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000899',true);
            insert into public.resume_config(user_id,resume_id) values(auth.uid(),gen_random_uuid());
            insert into public.resume_comment_scopes(kind,owner_user_id,resume_id,anchor_document,document_hash,projection_reference_date)
            select 'working',auth.uid(),resume_id,'{"nodes":[]}',repeat('a',64),current_date
            from public.resume_config where user_id=auth.uid();
            insert into public.resume_comment_collaboration_sessions(session_id,resume_id,scope_id,owner_user_id,expires_at)
            select 'running-editor-session', resume_id,id,auth.uid(),now()+interval '10 minutes'
            from public.resume_comment_scopes where owner_user_id=auth.uid();
          `)

          await assert.rejects(
            applyInTransaction(admin, ['20261231002500_retire_yjs_snapshots']),
            { code: '55006' },
          )

          await admin.query('rollback to savepoint old_editor')

          await checkAtsProgress(admin, (files) =>
            applyInTransaction(admin, files),
          )
        } finally {
          await admin.query('ROLLBACK')
        }
      },
    )

    await t.test(
      '协作私有频道仅允许房主和有效编辑成员收发消息，撤权后禁止接入',
      async () => {
        await admin.query('BEGIN')

        try {
          await installCollaboration(admin)

          await admin.query(
            await readFile(
              new URL('./collaboration-room.sql', import.meta.url),
              'utf8',
            ),
          )
        } finally {
          await admin.query('ROLLBACK')
        }
      },
    )

    await t.test('模板发布保留旧版，目录并发修改和版本冲突时整批回滚', () =>
      checkTemplatePromotion(admin, (files) =>
        applyInTransaction(admin, files),
      ),
    )

    await t.test('空库创建公开字体桶，重放迁移保留已有桶的配置', async () => {
      const migration = ['20261224091900_resume_fonts_bucket']

      await admin.query('BEGIN')

      try {
        await admin.query(`
          CREATE SCHEMA storage;
          CREATE TABLE storage.buckets (
            id text PRIMARY KEY, name text UNIQUE, public boolean,
            file_size_limit bigint, allowed_mime_types text[]
          );
        `)

        await applyInTransaction(admin, migration)

        const readBuckets = async () =>
          (await admin.query('SELECT * FROM storage.buckets')).rows

        assert.deepEqual(await readBuckets(), [
          {
            id: fontBucket,
            name: fontBucket,
            public: true,
            file_size_limit: '1048576',
            allowed_mime_types: ['font/woff2'],
          },
        ])

        await admin.query(`
          UPDATE storage.buckets
          SET public = false, file_size_limit = 524288, allowed_mime_types = null
        `)

        const existing = await readBuckets()

        await applyInTransaction(admin, migration)
        assert.deepEqual(await readBuckets(), existing)
      } finally {
        await admin.query('ROLLBACK')
      }
    })

    await t.test(
      '维护升级清理过期日志，投递核对工作稿，删除岗位返回当前与历史附件路径',
      () =>
        checkSubmissionSource(admin, async () => {
          await admin.query(`
            update private.backend_maintenance_config set github_stars_refresh_enabled=true;
            select cron.schedule('other-job','* * * * *','select 1');
            insert into cron.job_run_details(jobid,end_time)
              select jobid,t from cron.job cross join (values (now()-interval '8 days'),(now()),(null)) times(t);
            insert into cron.job_run_details values (999, now()-interval '10 days');
          `)

          await applyInTransaction(admin, [
            '20261230060000_maintenance',
            '20261230100000_admission',
            '20261231000000_retire_star_cache',
            '20261231001000_ai_settlement',
            '20261231015000_recognition',
          ])

          const cleanup = ['20261231023000_submission_files']

          await admin.query(`
            savepoint unfinished;
            insert into private.deleted_submission_files(owner_id,submission_id,file_path)
              select owner_id,submission_id,material->>'path' from submission_upgrade;
          `)

          await assert.rejects(applyInTransaction(admin, cleanup), {
            code: '55006',
            message: 'unfinished_submission_cleanup',
          })

          await admin.query('rollback to unfinished')
          await applyInTransaction(admin, cleanup)

          await admin.query(`
            insert into public.resume_config(user_id,resume_id) select owner_id,owner_id from submission_upgrade;
            insert into public.resume_shares(id,resume_id,user_id,token,snapshot,template_manifest)
              select owner_id,owner_id,owner_id,repeat('a',64),'{}','{}' from submission_upgrade;
            select public.consume_resume_share_password_attempt(owner_id,'ip',1,900,900),
                   public.consume_resume_share_owner_write(owner_id,1,60,60)
              from submission_upgrade;
            select public.check_resume_comment_rate_limit('anonymous:guest','network',owner_id,submission_id)
              from submission_upgrade;
          `)

          await applyInTransaction(admin, ['20261231062000_rate_limits'])

          await admin.query(
            await readFile(
              new URL('./maintenance.sql', import.meta.url),
              'utf8',
            ),
          )
        }),
    )

    await t.test(
      '工作台合并统计按本人读取，保留排序、周边界和局部错误',
      async () => {
        await admin.query('BEGIN')

        try {
          await admin.query(authRole)

          // 此库不安装投递材料的存储服务，只提供统计查询用到的列。
          await admin.query(`
          -- 20261013092216 的真实授权，隔离库未安装实时协作服务。
          GRANT USAGE ON SCHEMA private TO authenticated;
          ALTER TABLE public.company ADD COLUMN focused_at timestamptz;
          CREATE TABLE public.job_submissions (
            job_id uuid, user_id uuid, is_primary boolean, submitted_on date
          );
          GRANT SELECT ON public.job_submissions TO authenticated;
        `)

          await applyInTransaction(admin, [
            '20260728000001_add_company_archived',
            '20260728000002_add_company_next_action',
            '20260813000002_add_resume_comments',
            '20261101103929_latest_ats_read_projection',
            '20261125110254_scoped_performance_counts',
            '20261125112323_dashboard_ats_pending_counts',
            '20261125134024_workspace_ats_summary_and_trend',
            '20261125134212_workspace_job_summary',
            '20261221074000_workspace_insights',
            '20261221082000_workspace_sections',
          ])

          const checks = new URL('./workspace-insights.sql', import.meta.url)

          await admin.query(await readFile(checks, 'utf8'))
          await admin.query('RESET ROLE')
          await applyInTransaction(admin, ['20261223103000_workspace_contract'])

          await admin.query(
            await readFile(
              new URL('./workspace-contract.sql', import.meta.url),
              'utf8',
            ),
          )
        } finally {
          await admin.query('ROLLBACK')
        }
      },
    )

    await t.test(
      '审阅、展示和投递分享固定版本，换版与隐私规则生效',
      async () => {
        await admin.query('BEGIN')

        try {
          await admin.query(authRole)

          await applyInTransaction(admin, [
            ...shareMigrations,
            ...publicationMigrations,
          ])

          const checks = new URL('./share-versions.sql', import.meta.url)

          await admin.query(await readFile(checks, 'utf8'))

          await admin.query('RESET ROLE')

          // 与工作台一致，补齐隔离库未安装的实时协作迁移中的 schema 授权。
          await admin.query('GRANT USAGE ON SCHEMA private TO authenticated')

          await applyInTransaction(admin, shareSettingsMigrations)

          await admin.query(
            await readFile(
              new URL('./share-upgrade.sql', import.meta.url),
              'utf8',
            ),
          )

          await applyInTransaction(admin, ['20261229114000_share_publish'])

          await admin.query(
            await readFile(
              new URL('./share-password-handoff.sql', import.meta.url),
              'utf8',
            ),
          )

          await admin.query('RESET ROLE')

          await applyInTransaction(admin, [
            '20261230010000_share_creation',
            '20261230090000_share_publication',
            '20261231016000_share_metadata',
          ])

          await admin.query('SAVEPOINT pending_password')

          await admin.query(`UPDATE public.resume_shares SET
            is_active=false, password_hash=null, password_pending=true
            WHERE id=(SELECT pending_link FROM share_upgrade)`)

          await assert.rejects(
            applyInTransaction(admin, ['20261231041000_share']),
            { code: '55006', message: 'unfinished_share_password' },
          )

          await admin.query('ROLLBACK TO pending_password')
          await applyInTransaction(admin, ['20261231041000_share'])

          await admin.query(
            await readFile(
              new URL('./share-creation.sql', import.meta.url),
              'utf8',
            ),
          )
        } finally {
          // 保留原保存测试的基线，重跑时仍从相同的表结构应用分享迁移。
          await admin.query('ROLLBACK')
        }
      },
    )

    await t.test('评论授权与协作会话验证成员权限与退出', async () => {
      await admin.query('BEGIN')

      try {
        await installCollaboration(admin)

        await admin.query(
          await readFile(
            new URL('./comment-contracts.sql', import.meta.url),
            'utf8',
          ),
        )
      } finally {
        await admin.query('ROLLBACK')
      }
    })

    await t.test('普通快照去重、活动版本切换与恢复重放', async () => {
      await admin.query('BEGIN')

      try {
        await admin.query(authRole)

        await applyInTransaction(admin, [
          ...shareMigrations,
          '20260817000002_fix_version_time_and_delete_with_shares',
          ...publicationMigrations,
          '20261223040000_share_creation_checkpoints',
          '20261223072000_restore_resume_version',
          '20261223080000_delete_confirmed_history_version',
          '20261223091000_history_write_receipts',
          '20261223100000_version_write_grants',
          '20261229010000_resume_yjs_states',
        ])

        await admin.query(
          await readFile(
            new URL('./history-upgrade.sql', import.meta.url),
            'utf8',
          ),
        )

        await applyInTransaction(admin, [
          '20261229111000_history_snapshot',
          '20261229115000_history_restore_projection',
          '20261231002500_retire_yjs_snapshots',
          '20261231004000_history_save',
          '20261231005000_history_restore',
          '20261231006000_history_delete',
          '20261231032000_history_restore',
          '20261231033000_history_save',
        ])

        await admin.query(
          await readFile(
            new URL('./history-quick-replay.sql', import.meta.url),
            'utf8',
          ),
        )

        await admin.query(
          await readFile(
            new URL('./history-write-receipts.sql', import.meta.url),
            'utf8',
          ),
        )
      } finally {
        await admin.query('ROLLBACK')
      }
    })

    await checkPublication(t, admin, options, {
      schema: authSchema + authRole,
      base: [...migrations, ...shareMigrations],
      updates: [
        ...publicationMigrations,
        ...shareSettingsMigrations,
        '20261223061000_resume_metadata_edits',
        '20261223080000_delete_confirmed_history_version',
        '20261229114000_share_publish',
        '20261230010000_share_creation',
        '20261230090000_share_publication',
        '20261231006000_history_delete',
        '20261231008000_metadata_updates',
        '20261231016000_share_metadata',
        '20261231041000_share',
      ],
    })
  } finally {
    await admin.end()
  }
})
