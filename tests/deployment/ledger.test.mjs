import { test } from 'node:test'
import assert from 'node:assert/strict'
import { github } from '../../scripts/deployment/platforms.mjs'

function mock(t) {
  const env = {
    GITHUB_SHA: 'a'.repeat(40),
    VERCEL_PROJECT_ID: 'project',
    GITHUB_RUN_ID: '12',
    GITHUB_RUN_ATTEMPT: '2',
  }

  const states = []
  const records = []
  const result = { bad: false }

  t.mock.method(globalThis, 'fetch', async (url, { body }) => {
    const path = new URL(url).pathname

    if (body) {
      const data = JSON.parse(body)

      if (path.endsWith('/statuses')) {
        if (result.bad)
          return Response.json({ state: 'pending' }, { status: 201 })

        states.push(data.state)

        if (result.lost) throw Error('回执丢失')

        return Response.json(data, { status: 201 })
      }

      const record = {
        ...data,
        id: records.length + 1,
        creator: { login: 'github-actions[bot]' },
        sha: env.GITHUB_SHA,
      }

      records.unshift(record)

      return Response.json(record, { status: 201 })
    }

    return Response.json(
      path.endsWith('/statuses') ? [{ state: states.at(-1) }] : records,
    )
  })

  return { git: github(env), states, records, result }
}

test('发布检查点不留下进行中状态，取消和超时只标记本次最后的记录，保留恢复数据', async (t) => {
  const { git, states, records } = mock(t)

  await git.record({ phase: 'database' })
  await git.record({ phase: 'edge-resume-import' })
  assert.deepEqual(states, ['inactive', 'inactive'])
  await git.markFailure()
  assert.deepEqual(states, ['inactive', 'inactive', 'failure'])
  assert.equal((await git.latest()).phase, 'edge-resume-import')
  records[0].payload.attempt = '1'
  await git.markFailure()
  assert.equal(states.length, 3)
})

test('完成回执才记为成功，失败收尾不能覆盖成功或其他运行', async (t) => {
  const { git, states, records } = mock(t)

  await git.record({ phase: 'complete' })
  assert.equal((await git.latest()).phase, 'complete')
  await git.markFailure()
  assert.deepEqual(states, ['success'])
  await git.record({ phase: 'prepared' })
  records[0].payload.run = '11'
  await git.markFailure()
  assert.deepEqual(states, ['success', 'inactive'])
})

test('写入状态的回执异常不能放行，缺失成功状态的完成记录不能充当正式基线', async (t) => {
  const { git, result } = mock(t)

  result.bad = true
  await assert.rejects(git.record({ phase: 'prepared' }))
  await assert.rejects(git.record({ phase: 'complete' }))
  await assert.rejects(git.latest())
})

test('状态回执丢失后只回读已保存的状态，不能重复提交', async (t) => {
  const { git, result, states } = mock(t)

  result.lost = true
  await git.record({ phase: 'complete' })
  assert.deepEqual(states, ['success'])
  assert.equal((await git.latest()).phase, 'complete')
})
