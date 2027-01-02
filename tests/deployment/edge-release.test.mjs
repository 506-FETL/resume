import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  edgePlan,
  checkFunctions,
  applyEdge,
  backendChanged,
  observedFunctions,
} from '../../scripts/deployment/edge-release.mjs'
import {
  releaseApproval,
  checkPending,
} from '../../scripts/deployment/migration-policy.mjs'
import { git } from '../../scripts/deployment/git.mjs'

const inventory = (...slugs) => ({
  slugs: slugs.sort(),
  jwt: Object.fromEntries(slugs.map((slug) => [slug, false])),
})

const fn = (slug, options = {}) => ({
  slug,
  status: 'ACTIVE',
  version: 1,
  verify_jwt: false,
  ...options,
})

test('生产旧、新已知函数可并存，新增、更新及退役由清单自动计算', () => {
  const base = inventory('kept', 'old')
  const target = inventory('kept', 'new')
  const live = [fn('kept'), fn('old')]

  const plan = edgePlan(live, base, target, true)

  assert.deepEqual(plan, {
    added: ['new'],
    retired: ['old'],
    authChanges: [],
    observed: observedFunctions(live),
    deploy: ['kept', 'new'],
    remove: ['old'],
  })

  // 上次部署已经创建新函数、删除旧函数，重新计划不会尝试重复删除。
  assert.deepEqual(edgePlan([fn('kept'), fn('new')], base, target, true), {
    ...plan,
    observed: observedFunctions([fn('kept'), fn('new')]),
    remove: [],
  })

  assert.throws(
    () => edgePlan([...live, fn('unknown')], base, target, true),
    /未知生产函数/,
  )

  assert.throws(
    () => edgePlan([fn('old')], base, target, true),
    /缺失已发布函数/,
  )

  assert.throws(
    () =>
      edgePlan(
        [fn('kept', { verify_jwt: true }), fn('old')],
        base,
        target,
        true,
      ),
    /鉴权/,
  )

  assert.throws(
    () => edgePlan([fn('kept'), fn('kept'), fn('old')], base, target, true),
    /重复/,
  )
})

test('无后端变更时不部署，但有中间后端改动时覆盖全部目标函数', () => {
  const target = inventory('first', 'second')
  const live = [fn('first'), fn('second')]

  assert.deepEqual(edgePlan(live, target, target, false).deploy, [])

  assert.deepEqual(edgePlan(live, target, target, true).deploy, [
    'first',
    'second',
  ])

  checkFunctions(live, target)

  for (const patch of [
    { version: null },
    { status: 'ERROR' },
    { verify_jwt: true },
    { slug: 'unknown' },
  ])
    assert.throws(() =>
      checkFunctions([fn('first', patch), fn('second')], target),
    )
})

test('鉴权变更、函数退役即便没有待执行迁移也必须批准清单，不能复用其他审批', () => {
  const sha = 'a'.repeat(40)
  const base = inventory('old', 'kept')
  const target = inventory('kept')

  target.jwt.kept = true

  const edge = edgePlan([fn('old'), fn('kept')], base, target, true)
  const approval = releaseApproval([], edge)

  assert.equal(approval.required, true)
  assert.deepEqual(edge.authChanges, [{ slug: 'kept', from: false, to: true }])
  assert.throws(() => checkPending([], sha, '', edge), /维护窗口/)
  checkPending([], sha, sha + ':' + approval.digest, edge)

  assert.throws(
    () =>
      checkPending([], sha, sha + ':' + approval.digest, {
        ...edge,
        observed: observedFunctions([fn('old', { version: 2 }), fn('kept')]),
      }),
    /维护窗口/,
  )

  assert.throws(
    () =>
      checkPending([], sha, sha + ':' + approval.digest, {
        ...edge,
        retired: ['another'],
      }),
    /维护窗口/,
  )

  assert.throws(
    () => checkPending([], 'b'.repeat(40), sha + ':' + approval.digest, edge),
    /维护窗口/,
  )

  // 退役已完成但鉴权未切换，以及鉴权已切换但旧函数仍在，均不可放行。
  for (const live of [
    [fn('kept')],
    [fn('old'), fn('kept', { verify_jwt: true })],
  ]) {
    const pending = edgePlan(live, base, target, true)

    assert.equal(releaseApproval([], pending).required, true)
    assert.throws(() => checkPending([], sha, '', pending), /维护窗口/)
  }

  const completed = edgePlan(
    [fn('kept', { verify_jwt: true })],
    base,
    target,
    true,
  )

  assert.equal(releaseApproval([], completed).required, false)
  checkPending([], sha, '', completed)
})

test('定时任务仍启用时不部署或删除，删除失败后只重试剩余目标', () => {
  const base = inventory('keep', 'old-a', 'old-b')
  const target = inventory('keep', 'new')
  let live = [fn('keep'), fn('old-a'), fn('old-b')]
  const writes = []
  let active = 1
  let failed = true

  const call = (resource, command, ...args) => {
    if (resource === 'db') {
      assert.equal(command, 'query')
      assert.ok(args.includes('--read-only'))

      return [{ active }]
    }

    if (command === 'list') return { functions: live }

    writes.push([command, ...args])

    if (command === 'deploy')
      live = [
        fn('keep', { version: 2 }),
        fn('new'),
        ...live.filter((item) => item.slug.startsWith('old-')),
      ]
    if (command === 'delete') {
      live = live.filter((item) => item.slug !== args[0])

      if (failed) {
        failed = false

        throw new Error('删除回执丢失')
      }
    }
  }

  const guard = () => {}

  const plan = () => edgePlan(live, base, target, true)

  assert.throws(() => applyEdge(plan(), target, call, guard), /仍有启用任务/)
  assert.deepEqual(writes, [])
  active = 0
  assert.throws(() => applyEdge(plan(), target, call, guard), /回执丢失/)
  assert.deepEqual(plan().remove, ['old-b'])
  applyEdge(plan(), target, call, guard)

  assert.deepEqual(
    writes.filter(([command]) => command === 'delete').map(([, slug]) => slug),
    ['old-a', 'old-b'],
  )

  checkFunctions(live, target)
})

test('部署目标尚未完成时不能退役旧接口', () => {
  const base = inventory('keep', 'old')
  const target = inventory('keep', 'new')
  const live = [fn('keep'), fn('old')]
  const writes = []

  const call = (resource, command, ...args) => {
    if (resource === 'db') return [{ active: 0 }]
    if (command === 'list') return { functions: live }

    writes.push([command, ...args])
  }

  assert.throws(
    () => applyEdge(edgePlan(live, base, target, true), target, call, () => {}),
    /函数清单不符/,
  )

  assert.equal(writes.length, 1)
  assert.equal(writes[0][0], 'deploy')
})

test('首尾相同但提交区间曾经修改过函数，仍需要重新部署', (t) => {
  const original = process.cwd()
  const root = mkdtempSync(join(tmpdir(), 'gresume-edge-history-'))

  t.after(() => {
    process.chdir(original)
    rmSync(root, { recursive: true, force: true })
  })

  process.chdir(root)
  git('init', '-q')
  git('config', 'user.email', 'test@example.invalid')
  git('config', 'user.name', 'Test')
  mkdirSync('supabase/functions/sample', { recursive: true })

  const file = 'supabase/functions/sample/index.ts'

  const commit = (contents) => {
    writeFileSync(file, contents)
    git('add', '.')
    git('commit', '-qm', contents)

    return git('rev-parse', 'HEAD')
  }

  const base = commit('before')

  writeFileSync('README.md', 'front-only')
  git('add', '.')
  git('commit', '-qm', 'front only')
  assert.equal(backendChanged(base), false)
  commit('after')
  commit('before')
  assert.equal(git('diff', base, 'HEAD', '--', file), '')
  assert.equal(backendChanged(base), true)
})
