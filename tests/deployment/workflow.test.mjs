import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { parse } from 'yaml'

function workflow(name) {
  return parse(readFileSync('.github/workflows/' + name + '.yml', 'utf8'))
}

test('生产发布仅显式传递所需密钥，并在审批后的发布步骤中使用', () => {
  const caller = workflow('ci').jobs.release
  const release = workflow('release-production')
  const job = release.jobs.production

  const step = job.steps.find(
    ({ run }) => run === 'node scripts/deployment/release.mjs',
  )

  const names = [
    'VERCEL_TOKEN',
    'VERCEL_AUTOMATION_BYPASS_SECRET',
    'SUPABASE_ACCESS_TOKEN',
    'SMOKE_EMAIL',
    'SMOKE_PASSWORD',
  ]

  assert.equal(caller.uses, './.github/workflows/release-production.yml')
  assert.equal(job.environment, 'Production')
  assert.deepEqual(Object.keys(caller.secrets ?? {}).sort(), names.toSorted())

  for (const name of names) {
    const expression = '${{ secrets.' + name + ' }}'

    assert.equal(caller.secrets[name], expression)
    assert.equal(release.on.workflow_call.secrets[name].required, true)
    assert.equal(step.env[name], expression)
  }
})
