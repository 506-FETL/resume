import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import {
  planRelease,
  publishRelease,
} from '../../scripts/deployment/github-release.mjs'

const previous = '# GResume\n\n## [1.0.0]\n\n旧版说明'
const current = '# GResume\n\n## [1.0.1]\n\n新功能\n\n## [1.0.0]\n\n旧版说明'
const sha = '1'.repeat(40)
const before = '2'.repeat(40)

test('只有新增版本章节才发版，不把前言、旧版或普通修订放进 Release', () => {
  assert.equal(planRelease(previous, previous), null)
  assert.equal(planRelease(previous, previous + '，补充注释'), null)

  assert.deepEqual(planRelease(previous, current), {
    tag: 'v1.0.1',
    body: '新功能',
  })

  assert.equal(planRelease('', previous).tag, 'v1.0.0')
})

test('不接受版本倒退、重复、空说明、错误格式和一次增加两个版本', () => {
  for (const notes of [
    current.replace('1.0.1', '0.9.0'),
    current.replace('1.0.1', '1.0.0'),
    current.replace('1.0.1', '1.2'),
    current.replace('新功能', ''),
    '## [1.0.2]\n其他\n' + current,
  ])
    assert.throws(() => planRelease(previous, notes))
})

function fixture() {
  const record = {
    id: 7,
    task: 'gresume-release',
    environment: 'gresume-ledger',
    creator: { login: 'github-actions[bot]' },
    sha,
    payload: {
      format: 1,
      phase: 'complete',
      operation: 'release',
      sha,
      before: { sha: before },
      target: { sha, marker: { sha } },
    },
  }

  const state = { record, tag: null, release: null, posts: [], verified: true }

  const api = async (path, body) => {
    if (path === 'deployments/7') return record
    if (path === 'deployments/7/statuses?per_page=1')
      return [{ state: state.verified ? 'success' : 'failure' }]
    if (path === 'git/ref/tags/v1.0.1') return state.tag
    if (path === 'releases/tags/v1.0.1') return state.release

    state.posts.push(path)

    if (path === 'git/refs') {
      assert.deepEqual(body, { ref: 'refs/tags/v1.0.1', sha })

      return (state.tag = { object: { type: 'commit', sha } })
    }
    if (path === 'releases') {
      assert.equal(body.target_commitish, sha)
      assert.equal(body.body, '新功能')
      state.release = { ...body, id: 3 }

      if (state.timeout) throw Error('创建超时')

      return state.release
    }

    throw Error('unexpected API')
  }

  const run = () =>
    publishRelease({
      api,
      sha,
      id: '7',
      notes: current,
      pushBase: before,
      readBefore: (key) => {
        assert.equal(key, before)

        return previous
      },
    })

  return { state, run, api }
}

test('首次上线创建精确提交标签和正式 Release，重跑不重复创建', async () => {
  const { state, run } = fixture()

  await run()
  await run()
  assert.deepEqual(state.posts, ['git/refs', 'releases'])
})

test('已有同提交标签时只补发说明，回执丢失后先读取远端', async () => {
  const { state, run } = fixture()

  state.tag = { object: { type: 'commit', sha } }
  state.timeout = true
  await run()
  assert.deepEqual(state.posts, ['releases'])
})

test('同名异提交、回退、未验收、错误来源或提交均不能发布', async () => {
  for (const reason of [
    'tag',
    'source',
    'rollback',
    'phase',
    'sha',
    'status',
  ]) {
    const { state, run } = fixture()

    if (reason === 'tag')
      state.tag = { object: { type: 'commit', sha: before } }
    if (reason === 'source') state.record.creator.login = 'someone'
    if (reason === 'rollback') state.record.payload.operation = 'rollback'
    if (reason === 'phase') state.record.payload.phase = 'promoting'
    if (reason === 'sha') state.record.payload.target.marker.sha = before
    if (reason === 'status') state.verified = false

    await assert.rejects(run())
    assert.deepEqual(state.posts, [])
  }
})

test('普通合并不沿用上次的版本标记', async () => {
  const { state, api } = fixture()

  await publishRelease({
    api,
    sha,
    id: '7',
    notes: current,
    pushBase: before,
    readBefore: () => current,
  })

  assert.deepEqual(state.posts, [])
})

test('恢复发布时缺少合并基线，不能用更早的线上版本推断标签', async () => {
  const { state, api } = fixture()

  await assert.rejects(
    publishRelease({
      api,
      sha,
      id: '7',
      notes: current,
      readBefore: () => previous,
    }),
  )

  assert.deepEqual(state.posts, [])
})

test('从源文件生成多个版本，检查模式只报错，重复生成不影响历史文章', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'changelog-'))

  t.after(() => rmSync(cwd, { recursive: true, force: true }))

  const prepare = (...args) =>
    execFileSync(
      process.execPath,
      [resolve('scripts/deployment/changelog.mjs'), ...args],
      { cwd, stdio: 'pipe' },
    )

  const write = (file, content) => writeFileSync(join(cwd, file), content)
  const read = (file) => readFileSync(join(cwd, file), 'utf8')
  const pages = 'src/pages/changelog/content/'

  mkdirSync(join(cwd, pages), { recursive: true })
  mkdirSync(join(cwd, 'releases'))
  write(pages + '2026-11-16.mdx', '旧文章')
  write('package.json', '{"version": "1.0.0"}')

  write(
    'releases/1.9.0.md',
    '---\ntitle: 初版\ndate: 2026-12-25\n---\n### 使用体验\n\n正文',
  )

  prepare()

  const first = read('CHANGELOG.md')

  write('releases/1.10.0.md', '---\n{}\n---\n### 维护\n\n升级')
  assert.throws(() => prepare('--check'))
  assert.equal(read('CHANGELOG.md'), first)
  prepare()
  assert.equal(prepare('--check').length, 0)
  assert.equal(prepare().length, 0)
  assert.equal(planRelease(first, read('CHANGELOG.md')).tag, 'v1.10.0')
  assert.equal(JSON.parse(read('package.json')).version, '1.10.0')
  assert.equal(read(pages + '2026-11-16.mdx'), '旧文章')
  assert.match(read(pages + '2026-12-25.mdx'), /正文/)
  write('releases/1.9.0.md', '---\n{}\n---\n### 维护\n\n调整')
  assert.throws(() => prepare('--check'), /遗留/)
})

test('同一份说明只把使用体验同步到站内，纯维护版本不产生站内通知', async () => {
  const { readNote } = await import('../../scripts/deployment/changelog.mjs')

  const body =
    '---\ntitle: 测试新功能\ndate: 2026-12-25\n---\n\n### 使用体验\n\n面向用户。\n\n### 部署与维护\n\n仅面向开发者。'

  const { page } = readNote('1.0.1', body)

  assert.match(page.content, /面向用户。/)
  assert.doesNotMatch(page.content, /仅面向开发者/)

  assert.equal(
    readNote('1.0.2', '---\n{}\n---\n### 部署与维护\n\n版本维护。').page,
    undefined,
  )

  assert.throws(() => readNote('v1.0.1', body))
})

test('未决版本由新 main 验收时，沿用原合并引入且内容未变的说明，标签指向已验收提交', async () => {
  const { state, api } = fixture()
  const original = '3'.repeat(40)
  const prior = '4'.repeat(40)

  state.record.payload.notesSha = original

  const publish = () =>
    publishRelease({
      api,
      sha,
      id: '7',
      notes: current,
      pushBase: before,
      readBefore: (commit) => (commit === prior ? previous : current),
      parentOf: (commit) => {
        assert.equal(commit, original)

        return prior
      },
    })

  await publish()
  await publish()
  assert.deepEqual(state.posts, ['git/refs', 'releases'])
})
