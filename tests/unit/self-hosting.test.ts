import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

const guide = readFileSync('docs/self-hosting.md', 'utf8')
const config = readFileSync('supabase/config.toml', 'utf8')
const commands = JSON.parse(readFileSync('package.json', 'utf8')).scripts

test('自托管指南按业务与运维列出所有配置的函数，一项不漏、不重复', () => {
  const functions = Array.from(
    config.matchAll(/^\[functions\.([\w-]+)\]/gm),
    (match) => match[1],
  )

  const optional = ['backend-ops-monitor', 'github-stars-refresh']
  const [core, maintenance] = guide.split('## 可选运维任务')

  const deployments = (text: string) =>
    Array.from(
      text.matchAll(/^supabase functions deploy ([\w-]+)/gm),
      (match) => match[1],
    ).sort()

  expect(deployments(core)).toEqual(
    functions.filter((name) => !optional.includes(name)).sort(),
  )

  expect(deployments(maintenance)).toEqual(optional)
})

test('开发验证列出的 pnpm 脚本都在 package.json 中定义', () => {
  const verification = guide.split('## 开发验证')[1]

  const scripts = Array.from(
    verification.matchAll(/pnpm ([a-z0-9:-]+)/g),
    (match) => match[1],
  )

  expect(scripts).toContain('test:e2e')

  for (const script of scripts) expect(commands[script]).toMatch(/\S/)
})
