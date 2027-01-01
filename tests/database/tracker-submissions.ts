import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import type { Client } from 'pg'

export async function installSubmissionWorkflow(client: Client) {
  // 隔离库不安装存储服务，仅提供迁移声明存储策略所需的表。岗位、投递、模板和触发器均用真实迁移。
  await client.query(`
    GRANT USAGE ON SCHEMA private TO authenticated;
    CREATE SCHEMA storage;
    CREATE TABLE storage.buckets (
      id text PRIMARY KEY, name text, public boolean,
      file_size_limit bigint, allowed_mime_types text[]
    );
    CREATE TABLE storage.objects (bucket_id text, name text);
    -- 旧迁移的调度函数需要 pg_net，隔离测试不发网络请求。
    CREATE SCHEMA net;
    CREATE FUNCTION net.http_post(url text, body jsonb, headers jsonb, timeout_milliseconds integer)
      RETURNS bigint LANGUAGE sql AS $$SELECT 1::bigint$$;
    CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$SELECT current_user::text$$;
  `)

  await client.query(
    await readFile(
      new URL('./maintenance-fixture.sql', import.meta.url),
      'utf8',
    ),
  )

  for (const name of [
    '20260728000001_add_company_archived',
    '20260728000002_add_company_next_action',
    '20260728000003_add_company_activities_contacts',
    '20260807000001_add_ai_credits',
    '20260811000001_add_github_stars',
    '20260813000002_add_resume_comments',
    '20260816084543_move_github_stars_to_edge_cache',
    '20260814000001_add_version_centric_resume_comments',
    '20260816073703_add_ai_credit_reservations',
    '20260816074307_add_backend_operation_metrics',
    '20260816170453_add_backend_maintenance_jobs',
    '20261014131437_tracker_workflow_stages',
    '20261018095226_enable_independent_github_stars_refresh',
    '20261022123805_official_resume_template_resources',
    '20261025093029_resume_import_cache_and_limits',
    '20261026103110_job_submissions_profile',
    '20261028063058_tracker_company_processes',
    '20261028075751_tracker_focus',
    '20261125134212_workspace_job_summary',
    '20261126090600_tracker_pages',
    '20261218140100_tracker_board_rank',
    '20261218140200_tracker_confirmed_moves',
    '20261222080000_tracker_company_logo',
    '20261223041000_tracker_material_corrections',
    '20261223051000_tracker_workflow_integrity',
    '20261223075000_confirmed_tracker_deletion',
    '20261223075100_confirmed_tracker_fields',
    '20261223075200_submission_detail_corrections',
    '20261223090000_submission_source_revision',
    '20261229112000_submission_material',
    '20261229115900_tracker_event_labels',
    '20261229120000_submission_cleanup',
    '20261230050000_tracker',
    '20261230110000_tracker_deletion',
    '20261231010000_delete_tracker_jobs',
    '20261231011000_submissions',
    '20261231012000_tracker_fields',
    '20261231021000_tracker_follow_up',
    '20261231022000_tracker_history',
    '20270101090000_tracker_write_contracts',
    '20270101100000_tracker_paging',
    '20270101140000_tracker_retry_comment_access',
  ]) {
    const file = new URL(
      `../../supabase/migrations/${name}.sql`,
      import.meta.url,
    )

    let migration = await readFile(file, 'utf8')

    if (name === '20260816170453_add_backend_maintenance_jobs')
      migration = migration.replace(/^CREATE EXTENSION .*;$/gm, '')

    if (name === '20261229112000_submission_material') {
      await client.query(
        await readFile(
          new URL('./submission-upgrade.sql', import.meta.url),
          'utf8',
        ),
      )
    }

    if (name === '20261231021000_tracker_follow_up') {
      await client.query(
        await readFile(
          new URL('./tracker-legacy.sql', import.meta.url),
          'utf8',
        ),
      )
    }

    await client.query(migration.replace(/^begin;([\s\S]*)commit;\s*$/i, '$1'))
  }

  await client.query(`do $test$
    declare
      old submission_upgrade%rowtype;
      repeated jsonb;
    begin
      select * into strict old from submission_upgrade;
      assert to_regclass('public.job_submission_correction_receipts') is null;
      assert to_regclass('private.retired_submission_corrections') is null;
      assert to_regprocedure('public.resolve_job_submission(uuid,uuid,uuid)') is null;
      assert to_regprocedure('public.update_tracker_company_policy(uuid,text)') is null;
      assert not has_function_privilege('anon','public.update_tracker_company_policy(uuid,text,text)','execute');
      assert not has_function_privilege('authenticated','public.update_job_submission_details(uuid,uuid,jsonb,text)','execute');
      assert (select count(*)=1 and bool_and(id=old.submission_id) from public.job_submissions where job_id=old.job_id);
      assert (select count(*)=1 and bool_and(s.note='最新版') from public.job_submissions s join public.company j on j.id=s.job_id where j.position='旧岗位');
      assert (select count(*)=2 from public.job_submission_revisions r join public.job_submissions s on s.id=r.submission_id where s.note='最新版');
      assert exists (select from public.job_submission_revisions where submission_id=old.submission_id and before_snapshot->>'note'='手选之后的记录');
      assert (select stage_details #>> '{0,source_stage}'='interview' and activities #>> '{0,to_stage}'='screen'
        and activities #>> '{3,from_stage}'='interview' and activities #>> '{3,to_stage}'='rejected'
        and not (activities->2 ? 'to_stage') and activities #>> '{1,to_stage}'='applied'
        from public.company where position='旧岗位');
      assert not private.tracker_has_response('saved','[]','[{"type":"status_change","label":"推进到「面试中」"}]');
      perform set_config('request.jwt.claim.sub',old.owner_id::text,true);
      set local role authenticated;
      assert public.get_workspace_job_summary(old.owner_id,current_date,now(),current_date)->>'applied'='2';
      assert public.get_tracker_job_counts(current_date,now())->>'historicalApplied'='2';
      assert (select count(*)=2 from public.get_tracker_job_page(false,false,32,null,null,null,'{}'));
      assert (select count(*)=1 and bool_and(status='rejected')
        from public.get_tracker_job_page(false,true,12,null,null,null,'{"status":"rejected"}'));
      assert (select count(*)=1 and bool_and(id=old.job_id)
        from public.get_tracker_job_page(false,false,32,null,null,null,
          jsonb_build_object('metric','pending','today',current_date,'staleBefore',now()+interval '1 day')));
      reset role;
      set local role service_role;
      repeated := public.save_job_submission_material(
        old.owner_id,old.submission_id,old.job_id,old.input,old.material,true,'核对原件'
      );
      assert repeated is not null and not (repeated ? 'correctionOperationId');
      reset role;
    end
  $test$;`)
}

export async function checkSubmissionSource(
  client: Client,
  upgradeMaintenance: () => Promise<void>,
) {
  const account = randomUUID()
  const other = randomUUID()
  const resume = randomUUID()
  const company = randomUUID()
  const job = randomUUID()
  const secondJob = randomUUID()
  const submission = randomUUID()
  const original = '2026-12-22T10:10:10.123456Z'
  const material = { kind: 'platform', resumeId: resume, versionId: null }

  const input = {
    submittedOn: '2026-12-22',
    channel: '官网',
    note: null,
  }

  await client.query('BEGIN')

  try {
    await installSubmissionWorkflow(client)
    await upgradeMaintenance()

    await client.query('INSERT INTO auth.users (id) VALUES ($1), ($2)', [
      account,
      other,
    ])

    await client.query(
      `INSERT INTO public.resume_config (user_id,resume_id,updated_at,basics,template_binding)
       VALUES ($1,$2,$3,'{"name":"原稿"}','{"source":"official","templateId":"default","templateVersion":1}')`,
      [account, resume, original],
    )

    await client.query(
      "INSERT INTO public.tracker_companies (id,user_id,name) VALUES ($1,$2,'青山')",
      [company, account],
    )

    await client.query(
      `INSERT INTO public.company (id,user_id,tracker_company_id,company,position,location)
       VALUES ($1,$3,$4,'青山','前端','上海'), ($2,$3,$4,'青山','设计','上海')`,
      [job, secondJob, account, company],
    )

    await client.query('savepoint board')

    await client.query(
      `insert into public.company(user_id, tracker_company_id, company, position, location, status, created_at, focused_at)
       select $1, $2, '青山', '校招' || n, '杭州', 'saved',
         '2026-12-24'::timestamptz + (n / 2) * interval '1 minute',
         case when n <= 14 then now() end
       from generate_series(1,15) n`,
      [account, company],
    )

    await client.query("select set_config('request.jwt.claim.sub',$1,true)", [
      account,
    ])

    const boardPage = async (cursor?: { id: string; created_at: Date }) => {
      await client.query('set local role authenticated')

      const { rows } = await client.query(
        `select id, created_at from public.get_tracker_job_page(
          false, true, 12, 'saved', $1, $2, '{"keyword":"校招","focused":true}'
        )`,
        [cursor?.created_at, cursor?.id],
      )

      await client.query('reset role')

      return rows
    }

    const firstPage = await boardPage()

    assert.equal(firstPage.length, 12)

    const cursor = firstPage[11]

    await client.query('delete from public.company where id=$1', [cursor.id])

    const nextPage = await boardPage(cursor)

    assert.equal(nextPage.length, 2)

    assert.equal(
      new Set([...firstPage, ...nextPage].map((row) => row.id)).size,
      14,
    )

    await client.query('rollback to savepoint board')

    await client.query('savepoint binding')

    const foreignResume = randomUUID()

    await client.query(
      'insert into public.resume_config (user_id,resume_id) values ($1,$2)',
      [other, foreignResume],
    )

    await client.query("select set_config('request.jwt.claim.sub',$1,true)", [
      account,
    ])

    await client.query('set local role authenticated')

    const draft = {
      id: randomUUID(),
      company: '未关联',
      position: '研发',
      resume_id: resume,
      location: '',
      source: null,
    }

    const create = (payload: Record<string, unknown> = draft) =>
      client.query('select id,company from public.create_tracker_process($1)', [
        payload,
      ])

    assert.equal((await create()).rows[0].id, draft.id)
    assert.equal((await create()).rows[0].id, draft.id)

    assert.equal(
      (
        await client.query(
          "select id from public.tracker_companies where name='未关联'",
        )
      ).rowCount,
      1,
    )

    const linked = {
      ...draft,
      id: randomUUID(),
      company: '旧公司名',
      tracker_company_id: company,
      company_logo: null,
      stage_details: [],
      interview_sub_stages: [],
      activities: [],
      contacts: [],
      archived: false,
      jd_text: null,
      salary: null,
      next_action: null,
      next_action_date: null,
    }

    const created = (await create(linked)).rows

    assert.deepEqual(created, [{ id: linked.id, company: '青山' }])
    assert.deepEqual((await create(linked)).rows, created)

    // 传入空地点与非插入字段重试同一岗位编号时，仍幂等返回原记录。
    assert.deepEqual(
      (
        await create({
          ...linked,
          location: null,
          archived: true,
          activities: [{ id: 'ignored' }],
          next_action: '忽略',
        })
      ).rows,
      created,
    )

    await client.query('savepoint created')

    await assert.rejects(create({ ...draft, position: '运营' }), {
      message: 'job_creation_conflict',
    })

    await client.query('rollback to savepoint created')

    await client.query("select set_config('request.jwt.claim.sub',$1,true)", [
      other,
    ])

    await assert.rejects(create(), { message: 'resume_not_found' })
    await client.query('rollback to savepoint created')

    const setPolicy = (value: string) =>
      client.query(
        "select public.update_tracker_company_policy($1,$2,'unknown')",
        [company, value],
      )

    await setPolicy('multiple_active')
    await setPolicy('multiple_active')
    await client.query('savepoint policy')

    await assert.rejects(setPolicy('single_active'), {
      message: 'company_policy_conflict',
    })

    await client.query('rollback to savepoint policy')

    const bind = (target: string) =>
      client.query(
        'update public.company set resume_id=$1 where id=$2 and user_id=$3 and resume_id is null returning resume_id',
        [target, job, account],
      )

    await client.query('savepoint denied')
    await assert.rejects(bind(foreignResume), { code: '42501' })
    await client.query('rollback to savepoint denied')
    assert.deepEqual((await bind(resume)).rows, [{ resume_id: resume }])

    assert.equal(
      (await bind(foreignResume)).rowCount,
      0,
      '旧页面不能改掉已更换的简历',
    )

    await client.query('rollback to savepoint binding')

    await client.query(`savepoint focus_change`)

    await client.query(
      'update public.company set referred_from_job_id=$1 where id=$2',
      [job, secondJob],
    )

    await client.query(
      'update public.company set focused_at=now() where id=$1',
      [job],
    )

    await client.query('set local role service_role')

    const remove = (owner: string) =>
      client.query('select public.delete_tracker_jobs($1,$2) as result', [
        owner,
        [job, secondJob],
      ])

    await client.query('savepoint foreign_owner')
    await assert.rejects(remove(randomUUID()), { code: '42501' })
    await client.query('rollback to savepoint foreign_owner')

    assert.deepEqual((await remove(account)).rows[0].result, {
      deleted: 2,
      file_paths: [],
    })

    await client.query('rollback to savepoint focus_change')

    await client.query('SET LOCAL ROLE service_role')

    async function submit(id = submission, target = job) {
      const { rows } = await client.query(
        "SELECT public.save_job_submission_material($1,$2,$3,$4,$5,false,'') AS receipt",
        [account, id, target, input, material],
      )

      return rows[0].receipt
    }

    async function conflict(
      attempt: () => Promise<unknown>,
      message: string,
      detail?: string,
    ) {
      await client.query('SAVEPOINT attempt')

      await assert.rejects(attempt(), {
        code: '23505',
        message,
        ...(detail ? { detail } : {}),
      })

      await client.query('ROLLBACK TO SAVEPOINT attempt')
      await client.query('RELEASE SAVEPOINT attempt')
    }

    await client.query('savepoint foreign_resume')

    await assert.rejects(
      client.query(
        'select public.save_job_submission_material($1,$2,$3,$4,$5)',
        [
          account,
          submission,
          job,
          input,
          { ...material, resumeId: randomUUID() },
        ],
      ),
      { code: '42501' },
    )

    await client.query('rollback to savepoint foreign_resume')

    const receipt = await submit()

    assert.equal(receipt.id, submission)
    assert.equal(receipt.job_id, job)
    assert.equal(receipt.material_kind, 'platform')
    assert.equal('snapshot' in receipt, false)
    assert.equal('request_payload' in receipt, false)
    await conflict(() => submit(), 'submission_already_recorded', submission)

    const edited = await client.query(
      `UPDATE public.resume_config SET basics = '{"name":"新稿"}' WHERE resume_id = $1
       RETURNING to_jsonb(updated_at) AS revision, updated_at <> $2::timestamptz AS changed`,
      [resume, original],
    )

    assert.equal(edited.rows[0].changed, true)

    // 简历后续编辑不修改投递留档，同一岗位不会生成第二条主投递。
    await conflict(
      () => submit(randomUUID()),
      'submission_already_recorded',
      submission,
    )

    const saved = await client.query(
      `SELECT s.id,
              s.snapshot #>> '{basics,name}' AS name, c.status,
              c.workflow_revision::int AS workflow, jsonb_array_length(c.activities) AS events,
              c.activities #>> '{-1,from_stage}' AS source, c.activities #>> '{-1,to_stage}' AS target,
              c.activities #>> '{-1,label}' AS label
       FROM public.job_submissions s JOIN public.company c ON c.id = s.job_id
       WHERE s.user_id = $1`,
      [account],
    )

    assert.deepEqual(saved.rows, [
      {
        id: submission,
        name: '原稿',
        status: 'applied',
        workflow: 1,
        events: 1,
        source: 'saved',
        target: 'applied',
        label: '',
      },
    ])

    await client.query('SAVEPOINT rules')
    await client.query('RESET ROLE')

    await client.query(
      "UPDATE public.tracker_companies SET process_policy='single_active' WHERE id=$1",
      [company],
    )

    await assert.rejects(
      client.query("UPDATE public.company SET status='interview' WHERE id=$1", [
        secondJob,
      ]),
      { message: 'active_process_conflict', detail: job },
    )

    await client.query('ROLLBACK TO SAVEPOINT rules')

    await client.query('SAVEPOINT reassign')
    await client.query('RESET ROLE')

    const destination = randomUUID()

    await client.query(
      "insert into public.tracker_companies(id,user_id,name) values ($1,$2,'新公司')",
      [destination, account],
    )

    await client.query("select set_config('request.jwt.claim.sub',$1,true)", [
      account,
    ])

    await client.query('SET LOCAL ROLE authenticated')

    const moved = await client.query(
      'update public.company set tracker_company_id=$2 where id=$1 returning workflow_revision::int as rev',
      [job, destination],
    )

    assert.equal(moved.rows[0].rev, 1, '更换公司不改变流程修订')

    assert.equal(
      (
        await client.query(
          'update public.company set archived=true where id=$1',
          [job],
        )
      ).rowCount,
      1,
    )

    assert.deepEqual(
      (
        await client.query(
          "select has_column_privilege('public.company', 'user_id','update') as owner,has_column_privilege('public.company','status','update') as status",
        )
      ).rows[0],
      { owner: false, status: false },
    )

    await client.query("select set_config('request.jwt.claim.sub',$1,true)", [
      other,
    ])

    assert.equal(
      (
        await client.query(
          "update public.company set position='其他账号' where id=$1",
          [job],
        )
      ).rowCount,
      0,
    )

    await client.query('ROLLBACK TO SAVEPOINT reassign')

    await client.query('SAVEPOINT reopen')
    await client.query('RESET ROLE')

    await client.query("SELECT set_config('request.jwt.claim.sub',$1,true)", [
      account,
    ])

    await client.query('SET LOCAL ROLE authenticated')

    await client.query(
      `SELECT public.write_tracker_workflow($1,1,jsonb_build_object(
        'status','rejected',
        'stage_details',c.stage_details || '[{"stage":"rejected","status":"已拒绝","notes":"","source_stage":"applied"}]'::jsonb,
        'interview_sub_stages','[]'::jsonb,
        'activities',c.activities || jsonb_build_array(jsonb_build_object(
          'id',gen_random_uuid(),'type','status_change','from_stage','applied','to_stage','rejected','label','旧的结束文字'
        ))
      )) FROM public.company c WHERE id=$1`,
      [job],
    )

    const updateNote = (revision: number) =>
      client.query(
        `SELECT workflow_revision::int AS rev FROM public.write_tracker_workflow($1,$2,'{"activities":[]}')`,
        [job, revision],
      )

    await client.query('SAVEPOINT edits')

    await assert.rejects(
      client.query(
        `select public.write_tracker_workflow($1,2,'{"status":"offer"}')`,
        [job],
      ),
      { message: 'invalid_transition' },
    )

    await client.query('rollback to savepoint edits')
    assert.equal((await updateNote(2)).rows[0].rev, 3)

    const followUp = await client.query(
      `update public.company set next_action='跟进',next_action_date=current_date where id=$1
        returning workflow_revision::int as rev, next_action`,
      [job],
    )

    assert.deepEqual(followUp.rows, [{ rev: 3, next_action: '跟进' }])
    await updateNote(3)

    assert.equal(
      (
        await client.query(
          'select next_action from public.company where id=$1',
          [job],
        )
      ).rows[0].next_action,
      '跟进',
    )

    await assert.rejects(updateNote(2), {
      message: 'workflow_revision_conflict',
    })

    await client.query('ROLLBACK TO SAVEPOINT edits')

    await client.query("SELECT set_config('request.jwt.claim.sub',$1,true)", [
      other,
    ])

    await assert.rejects(updateNote(2), { message: 'job_not_found' })
    await client.query('ROLLBACK TO SAVEPOINT edits')

    const reopen = () =>
      client.query(
        "SELECT activities,interview_sub_stages,workflow_revision::int AS revision FROM public.reopen_tracker_process($1,'interview',current_date,'补面')",
        [job],
      )

    await client.query('savepoint legacy_rejection')
    await client.query('RESET ROLE')

    await client.query(
      `update public.company set stage_details='[{"stage":"interview","status":"已拒绝"}]' where id=$1 returning workflow_revision::int as rev`,
      [job],
    )

    await client.query('SET LOCAL ROLE authenticated')

    assert.equal(
      (await reopen()).rows[0].activities.at(-1).resume_details.source_stage,
      'interview',
    )

    await client.query('rollback to savepoint legacy_rejection')

    for (const empty of [null, 'null']) {
      await client.query('SAVEPOINT legacy_rounds')
      await client.query('RESET ROLE')

      await client.query(
        'update public.company set interview_sub_stages=$1::jsonb where id=$2 returning workflow_revision::int as revision',
        [empty, job],
      )

      await client.query('SET LOCAL ROLE authenticated')

      const restored = (await reopen()).rows[0]

      assert.deepEqual(
        restored.activities.at(-1).resume_details.history_round_ids,
        [],
      )

      assert.equal(restored.interview_sub_stages[0].label, '')
      await client.query('ROLLBACK TO SAVEPOINT legacy_rounds')
    }

    const {
      rows: [resumed],
    } = await reopen()

    assert.equal(resumed.revision, 3)
    assert.equal(resumed.activities.at(-2).label, '旧的结束文字')
    assert.equal(resumed.activities.at(-1).label, '')
    assert.equal(resumed.activities.at(-1).note, '补面')

    assert.equal(
      resumed.activities.at(-1).resume_details.source_stage,
      'applied',
    )

    assert.equal(resumed.interview_sub_stages.at(-1).origin, 'workflow_resume')
    await assert.rejects(reopen(), { message: 'invalid_reopen' })
    await client.query('ROLLBACK TO SAVEPOINT reopen')

    const correct = () =>
      client.query(
        "SELECT public.save_job_submission_material($1,$2,$3,$4,$5,true,'') AS receipt",
        [account, submission, job, {}, material],
      )

    const changed = (await correct()).rows[0].receipt

    assert.ok(changed.supplemented_at)
    assert.deepEqual((await correct()).rows[0].receipt, changed)

    assert.deepEqual(
      (
        await client.query(
          'select reason from public.job_submission_revisions where submission_id=$1',
          [submission],
        )
      ).rows,
      [{ reason: null }],
    )

    const details = (patch: Record<string, unknown>, reason = '') =>
      client.query(
        'SELECT public.update_job_submission_details($1,$2,$3,$4) AS saved',
        [account, submission, patch, reason],
      )

    const channel = { channel: '面试官', expected: { channel: '官网' } }

    await details(channel, '已核对')
    await details(channel, '已核对')
    await client.query('savepoint correction')

    await assert.rejects(details({ ...channel, channel: '其他' }, '旧页面'), {
      message: 'submission_details_conflict',
    })

    await client.query('rollback to savepoint correction')

    const updated = (
      await details({ note: '已确认', expected: { note: null } })
    ).rows[0].saved

    assert.equal(updated.channel, '面试官')
    assert.equal(updated.note, '已确认')

    await client.query('savepoint old_stages')

    await client.query(
      "update public.company set stage_details='[]' where id=$1",
      [job],
    )

    const expected = { submittedOn: input.submittedOn }

    await details({ submittedOn: '2026-12-24', expected })

    const readDate = async () =>
      (
        await client.query(
          `select d->>'start_date' as date from public.company, lateral jsonb_array_elements(stage_details) d
        where id=$1 and d->>'stage'='applied'`,
          [job],
        )
      ).rows

    assert.deepEqual(await readDate(), [{ date: '2026-12-24' }])
    await client.query('rollback to savepoint old_stages')

    const dated = await details({ submittedOn: '2026-12-23', expected })

    assert.equal(dated.rows[0].saved.submitted_on, '2026-12-23')
    assert.deepEqual(await readDate(), [{ date: '2026-12-23' }])

    assert.equal(
      (await details({ note: null, expected: { note: '已确认' } })).rows[0]
        .saved.note,
      null,
    )

    assert.equal(
      (
        await client.query(
          'select count(*)::int as n from public.job_submission_revisions where user_id=$1',
          [account],
        )
      ).rows[0].n,
      2,
      '原件更正与信息更正各有一条历史，重试不重复追加',
    )

    const uploaded = randomUUID()
    const live = account + '/' + uploaded + '/a.pdf'

    await client.query(
      `INSERT INTO public.job_submissions (id,user_id,job_id,material_kind,file_path,file_name,file_mime,file_size,file_hash)
       VALUES ($1,$2,$3,'file',$4,'a.pdf','application/pdf',1,repeat('a',64))`,
      [uploaded, account, secondJob, live],
    )

    await client.query('savepoint duplicate')

    await assert.rejects(
      client.query(
        "insert into public.job_submissions (id,user_id,job_id,material_kind) values (gen_random_uuid(),$1,$2,'pending')",
        [account, secondJob],
      ),
      { code: '23505' },
    )

    await client.query('rollback to savepoint duplicate')

    const previous = account + '/' + randomUUID() + '/previous.docx'
    const foreign = other + '/' + randomUUID() + '/foreign.pdf'

    await client.query(
      `insert into public.job_submission_revisions(user_id,submission_id,before_snapshot,reason) values
        ($1,$2,jsonb_build_object('file_path',$3::text),'更正'),
        ($1,$2,jsonb_build_object('file_path',$4::text),'异常路径')`,
      [account, uploaded, previous, foreign],
    )

    await client.query('reset role')
    await client.query('set local role authenticated')
    await client.query('savepoint direct_delete')
    await assert.rejects(remove(account), { code: '42501' })
    await client.query('rollback to savepoint direct_delete')
    await client.query('set local role service_role')

    const result = (await remove(account)).rows[0].result

    assert.equal(result.deleted, 2)
    assert.deepEqual(result.file_paths.sort(), [live, previous].sort())
  } finally {
    await client.query('ROLLBACK')
  }
}
