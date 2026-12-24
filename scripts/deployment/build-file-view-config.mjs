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

const config = Object.fromEntries(
  names.map((name) => [name, env[name] ?? null]),
)

await mkdir(join(root, 'build'), { recursive: true })

await writeFile(
  join(root, 'build/experience-file-view-config.json'),
  JSON.stringify(config, null, 2) + '\n',
)
