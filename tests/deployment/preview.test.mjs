import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'

const url = 'https://preview.example.com'
const key = 'sb_publishable_preview'

function buildConfig(t, env) {
  const cwd = mkdtempSync(join(tmpdir(), 'resume-preview-'))

  t.after(() => rmSync(cwd, { recursive: true, force: true }))

  const result = spawnSync(
    process.execPath,
    [resolve('scripts/deployment/build-file-view-config.mjs')],
    {
      cwd,
      encoding: 'utf8',
      env: { VERCEL: '1', VERCEL_ENV: 'preview', ...env },
    },
  )

  return {
    ...result,
    path: join(cwd, 'build/experience-file-view-config.json'),
  }
}

test('Preview 缺少 Supabase 配置时同时指出两项，不能生成空配置', (t) => {
  const result = buildConfig(t, {})

  assert.equal(result.status, 1)
  assert.match(result.stderr, /VITE_SUPABASE_URL/)
  assert.match(result.stderr, /VITE_SUPABASE_PUBLISHABLE_KEY/)
  assert.equal(existsSync(result.path), false)
})

test('Preview 拒绝无效地址、CI 占位地址和非公开密钥，不打印值', (t) => {
  for (const [address, value] of [
    ['not-a-url', key],
    ['https://p0.invalid', key],
    [url, 'sb_secret_do_not_log'],
    [url, ''],
  ]) {
    const result = buildConfig(t, {
      VITE_SUPABASE_URL: address,
      VITE_SUPABASE_PUBLISHABLE_KEY: value,
    })

    assert.equal(result.status, 1)

    assert.match(
      result.stderr,
      address === url ? /PUBLISHABLE_KEY/ : /SUPABASE_URL/,
    )

    assert.doesNotMatch(result.stderr + result.stdout, /do_not_log/)
    assert.equal(existsSync(result.path), false)
  }
})

test('Preview 提供项目地址和公开密钥后生成两条 API 共用的配置', (t) => {
  const result = buildConfig(t, {
    VITE_SUPABASE_URL: url,
    VITE_SUPABASE_PUBLISHABLE_KEY: key,
  })

  assert.equal(result.status, 0, result.stderr)

  const config = JSON.parse(readFileSync(result.path, 'utf8'))

  assert.equal(config.VITE_SUPABASE_URL, url)
  assert.equal(config.VITE_SUPABASE_PUBLISHABLE_KEY, key)
})
