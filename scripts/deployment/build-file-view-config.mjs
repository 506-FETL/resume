import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { loadEnv } from 'vite'

const names = [
  'VITE_SUPABASE_URL',
  'VITE_SUPABASE_PUBLISHABLE_KEY',
  'VITE_EXPERIENCE_SOURCES_FUNCTION_REGION',
  'VITE_SUPABASE_FUNCTION_REGION',
]

// 仅向两个服务端入口提供公开的构建期默认值。运行时环境变量仍优先。
const root = process.cwd()
const env = loadEnv('production', root)

// Git 集成独立构建 Preview，缺少变量时 Vite 仍会将 undefined 写进浏览器代码。
if (process.env.VERCEL_ENV === 'preview') {
  const url = URL.parse(env.VITE_SUPABASE_URL)
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY
  const invalid = []

  if (
    url?.protocol !== 'https:' ||
    url.origin !== env.VITE_SUPABASE_URL ||
    url.hostname.endsWith('.invalid') ||
    url.hostname === 'your-project.supabase.co'
  )
    invalid.push('VITE_SUPABASE_URL')

  if (
    !/^sb_publishable_[A-Za-z0-9_-]+$/.test(key) ||
    key === 'sb_publishable_replace_me'
  )
    invalid.push('VITE_SUPABASE_PUBLISHABLE_KEY')

  if (invalid.length)
    throw new Error(
      'Vercel Preview 缺少有效的 Supabase 配置，请检查当前分支的 ' +
        invalid.join('、') +
        ' 后重新部署',
    )
}

const config = Object.fromEntries(
  names.map((name) => [name, env[name] ?? null]),
)

await mkdir(join(root, 'build'), { recursive: true })

await writeFile(
  join(root, 'build/experience-file-view-config.json'),
  JSON.stringify(config, null, 2) + '\n',
)
