import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { combinedCoverage } from './report.mjs'

function run(script, env = {}) {
  const result = spawnSync('pnpm', [script], {
    stdio: 'inherit',
    env: { ...process.env, ...env },
  })

  if (result.error) throw result.error
  if (result.status !== 0)
    throw new Error(script + ' 执行失败，停止生成汇总报告')
}

const root = resolve('tests/.cache')

mkdirSync(root, { recursive: true })

const directory = mkdtempSync(root + '/frontend-coverage-')

try {
  run('test:coverage')
  run('test:e2e', { FRONTEND_COVERAGE_DIR: directory })

  const passed = await combinedCoverage(
    'coverage/coverage-final.json',
    [directory],
    'coverage/frontend',
  )

  if (!passed) process.exitCode = 1
} finally {
  rmSync(directory, { recursive: true, force: true })
}
