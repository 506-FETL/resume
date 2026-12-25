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
  pendingRelease,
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

test('创建时绑定本次SHA，回执丢失后回读，已有标签和发布说明不得覆盖', () => {
  const plan = planRelease(previous, current)

  let tag = null,
    release = null,
    calls = 0

  const read = (path) => (path.startsWith('git/') ? tag : release)

  const write = (entry, target, exists) => {
    assert.equal(target, sha)
    assert.deepEqual(entry, plan)
    assert.equal(exists, !!tag)
    calls++
    tag = { object: { type: 'commit', sha } }
    release = {
      tag_name: entry.tag,
      body: entry.body,
      draft: false,
      prerelease: false,
    }

    return { status: 1, stderr: 'network timeout' }
  }

  const run = () => publishRelease(plan, sha, read, write)

  publishRelease(null, sha, read, write)
  assert.equal(calls, 0)
  run()
  run()
  assert.equal(calls, 1)
  release = null
  run()
  assert.equal(calls, 2)
  release.body = '另一个版本'
  assert.throws(run, /冲突/)
  tag.object.sha = before
  assert.throws(run, /同名/)
  assert.equal(calls, 2)
})

test('读取失败不创建版本，未收到创建回执时只尝试一次', () => {
  const plan = planRelease(previous, current)
  let calls = 0

  const write = () => {
    calls++

    return { status: 0 }
  }

  assert.throws(
    () =>
      publishRelease(
        plan,
        sha,
        () => {
          throw new Error('HTTP 403')
        },
        write,
      ),
    /403/,
  )

  assert.equal(calls, 0)
  assert.throws(() => publishRelease(plan, sha, () => null, write), /未确认/)
  assert.equal(calls, 1)
})

test('切流后巡检失败，下次通过时按正式 Release 补发修订过的版本说明', () => {
  const latest = { tag_name: 'v1.0.0', draft: false, prerelease: false }

  const read = (path) => {
    if (path === 'releases/latest') return latest

    assert.equal(path, 'git/ref/tags/v1.0.0')

    return { object: { type: 'commit', sha: before } }
  }

  const added = '3'.repeat(40)

  const history = (cmd, ...args) => {
    if (cmd === 'merge-base') {
      assert.deepEqual(args, [before, 'HEAD'])

      return before
    }
    if (cmd === 'log') {
      assert.ok(args.includes(before + '..HEAD'))
      assert.equal(args.at(-1), 'releases/1.0.1.md')

      return added
    }

    assert.equal(cmd, 'show')
    assert.equal(args[0], before + ':CHANGELOG.md')

    return previous
  }

  const notes = current.replace('新功能', '修订后的新功能')

  assert.deepEqual(pendingRelease(notes, sha, read, history), {
    tag: 'v1.0.1',
    body: '修订后的新功能',
  })

  assert.equal(pendingRelease(previous, sha, read, history), null)
  assert.throws(() => pendingRelease(previous, before, read, history), /冲突/)
  latest.body = '旧版说明'
  assert.equal(pendingRelease(previous, before, read, history), null)
  assert.throws(() => pendingRelease(notes, sha, () => null, history), /基线/)
  assert.throws(() => pendingRelease(notes, sha, read, () => sha), /祖先/)

  assert.throws(
    () =>
      pendingRelease(notes, sha, read, (cmd, ...args) =>
        cmd === 'log' ? '' : history(cmd, ...args),
      ),
    /新增/,
  )

  assert.throws(
    () => pendingRelease('## [1.0.2]\n其他\n' + notes, sha, read, history),
    /一个版本/,
  )
})

test('创建失败保留 gh 状态和错误类别，不回显凭据，也不重复创建', () => {
  for (const [stderr, reason] of [
    ['failed (HTTP 403)', /HTTP 403/],
    ['GraphQL: Resource not accessible by integration', /权限/],
    ['dial tcp: i/o timeout', /超时/],
  ]) {
    let calls = 0

    const create = () => {
      calls++

      return { status: 1, stderr: stderr + ' secret-value' }
    }

    assert.throws(
      () =>
        publishRelease(planRelease(previous, current), sha, () => null, create),
      (error) => {
        assert.match(error.message, reason)
        assert.doesNotMatch(error.message, /secret-value/)

        return true
      },
    )

    assert.equal(calls, 1)
  }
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
