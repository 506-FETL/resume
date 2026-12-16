import { mkdir, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { site, noindex } from './seo-config.mjs'
import { auditSite, publicUrls } from './seo-audit.mjs'
import { readGoogle } from './search-monitor/google.ts'
import { example } from './search-monitor/example.ts'
import { readCsv } from './search-monitor/csv.ts'
import { renderReport } from './search-monitor/report.ts'
import { recordCrawls } from './search-monitor/crawls.ts'

async function main() {
  const { values } = parseArgs({
    options: {
      google: { type: 'boolean' },
      demo: { type: 'boolean' },
      csv: { type: 'string' },
      previous: { type: 'string' },
    },
  })

  if (
    [values.google, values.csv, values.demo].filter(Boolean).length > 1 ||
    (values.previous && !values.csv)
  )
    throw Error(
      '请选择 --google、--csv 或 --demo 中的一种。--previous 只能搭配 --csv。',
    )

  const mode = values.csv
    ? 'csv'
    : values.demo
      ? 'demo'
      : values.google
        ? 'api'
        : 'technical'

  if (noindex && ['api', 'technical'].includes(mode))
    throw Error('请使用正式站配置构建并检查')

  const urls = await publicUrls()
  let data = { inspections: [], errors: [] }
  const token = process.env.GSC_ACCESS_TOKEN?.trim()

  if (mode === 'api' && !token)
    throw Error(
      '未提供临时 GSC_ACCESS_TOKEN，请在本机配置只读授权，或改用 --csv。',
    )

  const audit =
    mode === 'api' || mode === 'technical' ? await auditSite(urls) : undefined

  const technical = audit?.issues

  if (mode === 'api') {
    data = await readGoogle(
      site,
      audit.sitemapMatches ? urls : null,
      token,
      process.env.GSC_PROPERTY,
    )
  } else if (mode === 'csv') {
    try {
      data = await readCsv(values.csv, urls, values.previous)
    } catch (error) {
      if (error.code) throw Error('无法读取 CSV，请核对目录、编码和列数。')

      throw error
    }
  } else if (mode === 'demo') data = example(urls)

  const created = new Date().toISOString()

  const folder = join(
    homedir(),
    '.local',
    'share',
    'gresume',
    'search-reports',
    site.hostname,
  )

  const file = join(folder, mode + '-' + created.replaceAll(':', '-') + '.html')

  await mkdir(folder, { recursive: true, mode: 0o700 })

  if (mode === 'api' && data.inspections.length) {
    try {
      data.inspections = await recordCrawls(folder, data.inspections)
    } catch {
      data.errors.push(
        '未能读写本机抓取记录，请检查报告目录中的 observed-crawls.json。',
      )
    }
  }

  await writeFile(
    file,
    renderReport({ site: site.href, mode, urls, technical, created, ...data }),
    { mode: 0o600, flag: 'wx' },
  )

  process.stdout.write('本机报告 ' + file + '\n')

  if (technical?.length || data.errors.length) {
    console.error('部分检查未完成或有异常，请查看报告。')
    process.exitCode = 1
  }
}

try {
  await main()
} catch (error) {
  console.error(
    error.code === 'ENOENT'
      ? '未找到构建清单，请先运行 pnpm build。'
      : error.message,
  )

  process.exitCode = 1
}
