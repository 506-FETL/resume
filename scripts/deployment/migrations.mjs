import assert from 'node:assert/strict'
import { git } from './git.mjs'
import { readdirSync } from 'node:fs'

export function migrationFiles() {
  const files = readdirSync('supabase/migrations')
    .filter((f) => f.endsWith('.sql'))
    .sort()

  const versions = new Set()

  for (const file of files) {
    const version = /^(\d{14})_.+\.sql$/.exec(file)?.[1]

    assert(version && !versions.has(version), '迁移名称或版本重复 ' + file)
    versions.add(version)
  }

  assert(files.length, '缺少迁移文件')

  return files
}

export function upgradeBase(ref, files) {
  if (!ref || ref === '0'.repeat(40)) return files.length

  assert.match(ref, /^[a-f0-9]{40}$/)

  const base = git('merge-base', ref, 'HEAD')
  const dir = 'supabase/migrations/'

  const previous = git('ls-tree', '--name-only', base + ':supabase/migrations')
    .split('\n')
    .filter((f) => f.endsWith('.sql'))

  // 文件名及内容都不能改变，才可直接复用当前检出中的基线文件。
  assert.deepEqual(
    files.slice(0, previous.length),
    previous,
    '迁移只允许在末尾追加',
  )

  const args = ['--no-renames', '--diff-filter=MDT', '--name-only']

  assert(!git('diff', ...args, base, 'HEAD', '--', dir), '禁止改写已合并的迁移')

  return previous.length
}
