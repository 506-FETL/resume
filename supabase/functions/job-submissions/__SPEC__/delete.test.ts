import { strict as assert } from 'node:assert'
import { deleteTrackerJobs } from '../delete.ts'

Deno.test(
  '岗位删除成功后直接清理原件和历史文件，存储失败不重发删除',
  async () => {
    const paths = ['owner/a.pdf', 'owner/b.pdf']
    const removed: string[][] = []
    const calls: string[] = []

    const admin = {
      rpc(
        name: string,
        { p_owner, p_job_ids: [id] }: { p_owner: string; p_job_ids: string[] },
      ) {
        assert.equal(name, 'delete_tracker_jobs')
        assert.equal(p_owner, 'owner')
        calls.push(id)

        if (id === 'foreign') return { error: Error('job_not_found') }

        return { data: { deleted: 1, file_paths: id === 'job' ? paths : [] } }
      },
      storage: {
        from: () => ({
          remove: async (keys: string[]) => {
            removed.push(keys)

            return { error: Error('存储暂不可用') }
          },
        }),
      },
    } as unknown as Parameters<typeof deleteTrackerJobs>[0]

    assert.deepEqual(await deleteTrackerJobs(admin, 'owner', ['job']), {
      deleted: 1,
    })

    await deleteTrackerJobs(admin, 'owner', ['empty'])

    await assert.rejects(
      deleteTrackerJobs(admin, 'owner', ['foreign']),
      /job_not_found/,
    )

    assert.deepEqual(removed, [paths])
    assert.deepEqual(calls, ['job', 'empty', 'foreign'])
  },
)
