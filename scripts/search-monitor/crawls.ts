import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import type { Inspection } from './model.ts'

const history = z.record(z.url(), z.iso.datetime({ offset: true }))

export async function recordCrawls(
  folder: string,
  inspections: Inspection[],
): Promise<Inspection[]> {
  const path = join(folder, 'observed-crawls.json')

  const raw = await readFile(path, 'utf8').catch((error) => {
    if (error.code === 'ENOENT') return '{}'

    throw error
  })

  const times = history.parse(JSON.parse(raw))
  let changed = false

  for (const { url, lastCrawlTime } of inspections) {
    if (!lastCrawlTime) continue

    const previous = times[url]

    if (previous && Date.parse(previous) <= Date.parse(lastCrawlTime)) continue

    times[url] = lastCrawlTime
    changed = true
  }

  if (changed) await writeFile(path, JSON.stringify(times), { mode: 0o600 })

  return inspections.map((row) => ({ ...row, firstSeenCrawl: times[row.url] }))
}
