import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'

export const git = (...args) =>
  execFileSync('git', args, { encoding: 'utf8' }).trimEnd()

export function checkMain(env = process.env) {
  assert(
    env.GITHUB_REPOSITORY === '506-FETL/resume' &&
      env.GITHUB_REF === 'refs/heads/main' &&
      env.GITHUB_EVENT_NAME === 'push' &&
      env.RUNNER_ENVIRONMENT === 'github-hosted' &&
      env.GITHUB_REF_PROTECTED === 'true' &&
      env.GH_TOKEN,
    '仅允许受保护的 main 自动发布',
  )

  const head = execFileSync(
    'gh',
    ['api', 'repos/506-FETL/resume/branches/main', '--jq', '.commit.sha'],
    {
      encoding: 'utf8',
      env: { PATH: env.PATH, HOME: env.HOME, GH_TOKEN: env.GH_TOKEN },
    },
  ).trim()

  assert(
    /^[a-f0-9]{40}$/.test(head) &&
      head === env.GITHUB_SHA &&
      head === git('rev-parse', 'HEAD'),
    '提交已过期或检出版本错误',
  )
}

if (import.meta.main) checkMain()
