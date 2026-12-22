import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { loadEnv } from 'vite'

const root = new URL('../../', import.meta.url)
const env = loadEnv('production', fileURLToPath(root))

const names = [
  'VITE_SUPABASE_URL',
  'VITE_SUPABASE_PUBLISHABLE_KEY',
  'VITE_EXPERIENCE_SOURCES_FUNCTION_REGION',
  'VITE_SUPABASE_FUNCTION_REGION',
]

const config = Object.fromEntries(
  names.map((name) => [name, env[name] ?? null]),
)

await mkdir(new URL('build/', root), { recursive: true })

await writeFile(
  new URL('build/experience-file-view-config.json', root),
  JSON.stringify(config, null, 2) + '\n',
)
