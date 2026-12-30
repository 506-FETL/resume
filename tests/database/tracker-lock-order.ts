import type { ClientConfig } from 'pg'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { Client } from 'pg'
import { waitForLock } from './fixture.ts'
import { installSubmissionWorkflow } from './tracker-submissions.ts'

export async function checkTrackerLockOrder(
  source: Client,
  options: ClientConfig,
) {
  // 并发连接要能读到已提交的岗位及其触发器，不能沿用单连接用例的回滚事务。
  assert.equal(options.host, '127.0.0.1')
  assert.equal(options.database, 'resume_p0')

  const database = 'resume_p0_tracker_' + randomUUID().replaceAll('-', '')
  const first = new Client({ ...options, database })
  const second = new Client({ ...options, database })
  const owner = randomUUID()

  await source.query('CREATE DATABASE ' + database + ' TEMPLATE resume_p0')

  try {
    await first.connect()
    await second.connect()
    await first.query('BEGIN')
    await installSubmissionWorkflow(first)
    await first.query('insert into auth.users(id) values ($1)', [owner])
    await first.query('COMMIT')

    for (const client of [first, second]) {
      await client.query(
        "select set_config('request.jwt.claim.sub',$1,false)",
        [owner],
      )
    }

    const {
      rows: [{ pid }],
    } = await second.query('select pg_backend_pid() as pid')

    for (const action of ['move', 'reopen', 'submit', 'policy']) {
      const parent = randomUUID()
      const job = randomUUID()
      const active = randomUUID()

      await first.query(
        "insert into public.tracker_companies(id,user_id,name,process_policy) values ($1,$2,'青山',$3)",
        [
          parent,
          owner,
          action === 'policy' ? 'multiple_active' : 'single_active',
        ],
      )

      await first.query(
        `insert into public.company(id,user_id,tracker_company_id,company,position,location,status)
         values ($1,$2,$3,'青山','前端','上海',$4), ($5,$2,$3,'青山','设计','上海',$6)`,
        [
          job,
          owner,
          parent,
          action === 'reopen' ? 'rejected' : 'saved',
          active,
          action === 'policy' ? 'screen' : 'saved',
        ],
      )

      await first.query('BEGIN')
      await first.query('SET LOCAL ROLE authenticated')

      await first.query(
        "select public.update_tracker_company_policy($1,'single_active')",
        [parent],
      )

      await second.query(
        action === 'submit'
          ? 'SET ROLE service_role'
          : 'SET ROLE authenticated',
      )

      function advance() {
        if (action === 'submit') {
          return second.query(
            `select public.save_job_submission_material($1,gen_random_uuid(),$2,
               '{"submittedOn":"2026-12-22","expectedWorkflowRevision":0}','{"kind":"pending"}')`,
            [owner, job],
          )
        }

        if (action === 'reopen') {
          return second.query(
            "select public.reopen_tracker_process($1,gen_random_uuid(),'interview',current_date,'补面',0,false)",
            [job],
          )
        }

        return second.query(
          `select public.write_tracker_workflow($1,0,
             '{"status":"interview","stage_details":[],"interview_sub_stages":[],"activities":[]}')`,
          [job],
        )
      }

      // 第二个连接必须先等公司锁，否则第一个连接同步岗位标志时双方会互相等待。
      const pending = Promise.allSettled([advance()])

      await waitForLock(first, pid)

      await first.query(
        "select public.update_tracker_company_logo($1,'none')",
        [parent],
      )

      await first.query('COMMIT')

      const [result] = await pending

      if (action === 'policy') {
        assert.equal(result.status, 'rejected')
        assert.equal(result.reason.message, 'active_process_conflict')
        assert.equal(result.reason.detail, active)
      } else if (result.status === 'rejected') {
        throw result.reason
      }

      const { rows } = await first.query(
        'select status,company_logo from public.company where id=$1',
        [job],
      )

      assert.deepEqual(rows, [
        {
          status:
            action === 'policy'
              ? 'saved'
              : action === 'submit'
                ? 'applied'
                : 'interview',
          company_logo: 'none',
        },
      ])
    }
  } finally {
    await Promise.all([first.end(), second.end()])
    await source.query('DROP DATABASE ' + database)
  }
}
