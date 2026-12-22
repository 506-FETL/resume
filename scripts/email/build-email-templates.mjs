import { mkdir, readdir, writeFile } from 'node:fs/promises'

const templates = new URL('../../supabase/templates/', import.meta.url)
const output = new URL('dist/', templates)
const entries = await readdir(templates, { withFileTypes: true })

await mkdir(output, { recursive: true })

for (const entry of entries) {
  if (!entry.isDirectory() || entry.name === 'dist') continue

  const source = new URL(`${entry.name}/index.mjs`, templates)
  const { default: html } = await import(source)

  await writeFile(new URL(`${entry.name}.html`, output), html)
}
