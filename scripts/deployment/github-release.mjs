import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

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

function firstParent(sha) {
  assert.match(sha, shaPattern)

  return execFileSync('git', ['rev-parse', sha + '^1'], {
    encoding: 'utf8',
  }).trim()
}

function readBefore(sha) {
  assert.match(sha, shaPattern)

  const git = (...args) => execFileSync('git', args, { encoding: 'utf8' })

  return git('ls-tree', sha, '--', 'CHANGELOG.md')
    ? git('show', sha + ':CHANGELOG.md')
    : ''
}

// 写请求可能已生效。回读固定目标，绝不覆盖已有标签或重复发送创建请求。
async function createOnce(api, path, collection, data, verify) {
  let item = await api(path)

  if (!item) {
    try {
      await api(collection, data)
    } catch (error) {
      item = await api(path)

      if (!item) throw error
    }

    item ??= await api(path)
  }

  assert.ok(item && verify(item), '标签或发布记录冲突，请人工核对 ' + path)
}

export async function publishRelease({
  api,
  sha,
  id,
  notes,
  readBefore,
  pushBase,
  parentOf = firstParent,
}) {
  assert.match(sha, shaPattern)
  assert.match(id, /^[1-9]\d*$/)
  assert.match(pushBase, shaPattern, '缺少这次合并的基线')

  const path = 'deployments/' + id
  const record = await api(path)
  const data = record.payload

  assert.ok(
    String(record.id) === id &&
      record.task === 'gresume-release' &&
      record.environment === 'gresume-ledger' &&
      record.creator?.login === 'github-actions[bot]' &&
      record.sha === sha &&
      data?.format === 1 &&
      data.phase === 'complete' &&
      data.operation === 'release' &&
      data.sha === sha &&
      data.target?.sha === sha &&
      data.target?.marker?.sha === sha,
    '缺少本次提交的正式验收记录',
  )

  const [status] = await api(path + '/statuses?per_page=1')

  assert.equal(status?.state, 'success', '正式验收未成功')

  let plan = planRelease(readBefore(pushBase), notes)

  // 跨提交恢复只补原未决合并明确新增、且截至验收正文仍相同的版本。
  if (!plan && data.notesSha && data.notesSha !== sha) {
    const original = readBefore(data.notesSha)

    if (original === notes)
      plan = planRelease(readBefore(parentOf(data.notesSha)), original)
  }

  if (!plan) return

  const { tag, body } = plan

  await createOnce(
    api,
    'git/ref/tags/' + tag,
    'git/refs',
    { ref: 'refs/tags/' + tag, sha },
    (item) => item.object?.type === 'commit' && item.object.sha === sha,
  )

  await createOnce(
    api,
    'releases/tags/' + tag,
    'releases',
    {
      tag_name: tag,
      target_commitish: sha,
      name: 'GResume ' + tag,
      body,
      draft: false,
      prerelease: false,
      make_latest: 'legacy',
    },
    (item) =>
      item.tag_name === tag &&
      item.draft === false &&
      item.prerelease === false &&
      item.body?.replaceAll('\r\n', '\n').trim() === body,
  )

  process.stdout.write(`已核实 GitHub Release ${tag} ${sha}\n`)
}

async function github(path, body) {
  const response = await fetch(
    'https://api.github.com/repos/' + repo + '/' + path,
    {
      method: body ? 'POST' : 'GET',
      headers: {
        authorization: 'Bearer ' + process.env.GH_TOKEN,
        accept: 'application/vnd.github+json',
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30000),
      redirect: 'error',
    },
  )

  if (
    !body &&
    response.status === 404 &&
    /^(git\/ref|releases\/tags)\//.test(path)
  )
    return null

  assert.equal(
    response.status,
    body ? 201 : 200,
    'GitHub ' + path + ' 返回 ' + response.status,
  )

  return response.json()
}

if (import.meta.main) {
  const env = process.env
  const notes = readFileSync('CHANGELOG.md', 'utf8')

  if (process.argv.includes('--check')) {
    const plan = planRelease(readBefore(env.PR_BASE), notes)

    process.stdout.write(
      plan ? '生产验收后发布 ' + plan.tag + '\n' : '本次不新增版本\n',
    )
  } else {
    assert.ok(
      env.GITHUB_REPOSITORY === repo &&
        env.GITHUB_REF === 'refs/heads/main' &&
        ['push', 'workflow_dispatch'].includes(env.GITHUB_EVENT_NAME) &&
        env.GH_TOKEN,
      '仅限正式发布任务',
    )

    assert.equal(
      execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
      env.GITHUB_SHA,
    )

    await publishRelease({
      api: github,
      sha: env.GITHUB_SHA,
      id: env.LEDGER_ID,
      notes,
      readBefore,
      // 手动恢复没有 push 事件。跨提交的版本来源由正式验收记录提供。
      pushBase:
        env.GITHUB_EVENT_NAME === 'workflow_dispatch'
          ? firstParent(env.GITHUB_SHA)
          : env.PUSH_BASE,
    })
  }
}
