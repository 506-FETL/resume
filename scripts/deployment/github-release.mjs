import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { git } from './git.mjs'

export const versionPattern = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/

const repo = '506-FETL/resume'
const shaPattern = /^[0-9a-f]{40}$/

function entries(notes) {
  const parts = notes.replaceAll('\r\n', '\n').split(/^## /m).slice(1)
  let prior

  return parts.map((part) => {
    const [heading, ...lines] = part.split('\n')
    const version = /^\[([^\]]+)\]$/.exec(heading)?.[1]

    assert.match(version ?? '', versionPattern, '版本号必须符合 x.y.z 格式')

    const body = lines.join('\n').trim()

    assert.ok(
      body && body.length <= 120000,
      '缺少版本正文或超过 GitHub Release 限制',
    )

    if (prior)
      assert.ok(
        prior.localeCompare(version, 'en', { numeric: true }) > 0,
        '版本号须倒序且不能重复',
      )

    prior = version

    return { version, body }
  })
}

export function planRelease(previous, current) {
  const old = entries(previous)
  const next = entries(current)

  assert.ok(next.length, '找不到版本章节')

  const changed = old[0]?.version !== next[0].version

  assert.deepEqual(
    next.slice(changed ? 1 : 0).map((x) => x.version),
    old.map((x) => x.version),
    '每次只能新增一个版本，需保留历史版本',
  )

  return changed ? { tag: 'v' + next[0].version, body: next[0].body } : null
}

function readBefore(sha) {
  assert.match(sha, shaPattern)

  return git('ls-tree', sha, '--', 'CHANGELOG.md')
    ? git('show', sha + ':CHANGELOG.md')
    : ''
}

// gh 的原始输出可能含请求地址、正文或令牌。只保留可定位问题的状态和类别。
function diagnostic(result) {
  const stderr = result.stderr ?? ''
  const http = /\bHTTP \d{3}\b/.exec(stderr)?.[0]

  if (http) return http
  if (
    /not accessible|permission|forbidden|unauthorized|authentication/i.test(
      stderr,
    )
  )
    return '权限或认证失败'
  if (/timeout|timed out|deadline exceeded/i.test(stderr)) return '网络超时'
  if (/dial tcp|connection|no such host|TLS/i.test(stderr))
    return '网络连接失败'

  return result.error?.code ?? result.signal ?? '退出码 ' + result.status
}

function lookup(path) {
  const res = spawnSync('gh', ['api', 'repos/' + repo + '/' + path], {
    encoding: 'utf8',
  })

  if (res.status === 0) {
    try {
      return JSON.parse(res.stdout)
    } catch {
      throw new Error('gh api 返回的版本信息无法解析')
    }
  }
  if (/\(HTTP 404\)/.test(res.stderr)) return null

  throw new Error('无法核对 GitHub 标签或版本，gh api ' + diagnostic(res))
}

// 站点可能已经切流而巡检失败，已上线的 SHA 不能证明版本说明也发出去了。
export function pendingRelease(notes, sha, read = lookup, run = git) {
  const latest = read('releases/latest')
  const tag = latest?.tag_name

  assert(
    latest &&
      !latest.draft &&
      !latest.prerelease &&
      tag?.startsWith('v') &&
      versionPattern.test(tag.slice(1)),
    '缺少可信的正式 Release 基线',
  )

  const ref = read('git/ref/tags/' + tag)?.object

  assert(
    ref?.type === 'commit' && shaPattern.test(ref.sha),
    '正式 Release 基线标签异常',
  )

  const base = ref.sha

  assert(
    run('merge-base', base, 'HEAD') === base,
    '正式 Release 不在本次提交的祖先中',
  )

  const previous = run('show', base + ':CHANGELOG.md')
  const released = entries(previous)[0]

  assert('v' + released?.version === tag, '正式 Release 与版本记录不符')

  const plan = planRelease(previous, notes)

  if (!plan) {
    if (base === sha)
      assert(
        latest.body?.replaceAll('\r\n', '\n').trim() === released.body,
        '已有版本说明冲突',
      )

    return null
  }

  const file = 'releases/' + plan.tag.slice(1) + '.md'

  const added = run(
    'log',
    '--first-parent',
    '--diff-filter=A',
    '--format=%H',
    base + '..HEAD',
    '--',
    file,
  )

  assert(shaPattern.test(added), '无法确认版本说明只新增一次')

  return plan
}

function create({ tag, body }, sha, exists) {
  const args = [
    'release',
    'create',
    tag,
    '--target',
    sha,
    '--title',
    'GResume ' + tag,
  ]

  if (exists) args.push('--verify-tag')

  return spawnSync('gh', [...args, '--notes-file', '-'], {
    input: body,
    encoding: 'utf8',
  })
}

export function publishRelease(plan, sha, read = lookup, write = create) {
  if (!plan) return

  assert.match(sha, shaPattern)

  const { tag, body } = plan

  function inspect() {
    const ref = read('git/ref/tags/' + tag)

    if (ref)
      assert(
        ref.object.type === 'commit' && ref.object.sha === sha,
        '同名标签指向不同提交',
      )

    const release = read('releases/tags/' + tag)

    if (release)
      assert(
        ref &&
          !release.draft &&
          !release.prerelease &&
          release.tag_name === tag &&
          release.body?.replaceAll('\r\n', '\n').trim() === body,
        '已有版本说明冲突',
      )

    return { ref, release }
  }

  const { ref, release } = inspect()

  if (release) return

  // CLI 可能在服务端完成创建后失去回执，只回读，不重复写入。
  const result = write(plan, sha, !!ref)

  try {
    assert(inspect().release, '未确认 GitHub Release，请检查后单独重跑')
  } catch (error) {
    if (result.status !== 0)
      throw new Error(
        'gh release create ' + diagnostic(result) + '，' + error.message,
      )

    throw error
  }
}

if (import.meta.main) {
  const env = process.env
  const notes = readFileSync('CHANGELOG.md', 'utf8')

  if (process.argv.includes('--check')) {
    const plan = planRelease(readBefore(env.PR_BASE), notes)

    process.stdout.write(
      (plan ? '生产验收后发布 ' + plan.tag : '本次不新增版本') + '\n',
    )
  } else {
    const sha = env.GITHUB_SHA

    assert(
      env.GITHUB_REPOSITORY === repo &&
        env.GITHUB_REF === 'refs/heads/main' &&
        env.GITHUB_EVENT_NAME === 'push' &&
        env.GH_TOKEN &&
        git('rev-parse', 'HEAD') === sha,
      '仅限本次正式发布',
    )

    publishRelease(pendingRelease(notes, sha), sha)
  }
}
