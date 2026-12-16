import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parse } from 'csv-parse/sync'
import { z } from 'zod'
import {
  period,
  shift,
  addPair,
  type Metric,
  type SearchData,
  type Period,
} from './model.ts'

const dimension = {
  day: ['date', '日期'],
  devices: ['device', 'devices', '设备', '设备类型'],
  countries: [
    'country',
    'countries',
    '国家/地区',
    '国家或地区',
    '国家和地区',
    '国家',
  ],
  pages: [
    'top pages',
    'page',
    'pages',
    '热门网页',
    '热门页面',
    '网页',
    '页面',
    '排名靠前的网页',
  ],
  queries: [
    'top queries',
    'queries',
    'query',
    '热门查询',
    '热门查询字词',
    '查询',
    '查询词',
    '查询字词',
    '排名靠前的查询',
  ],
}

type Group = keyof typeof dimension

function number(value: string, integer: boolean) {
  const raw = value.trim()

  if (!/^(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?$/.test(raw))
    throw Error('数据列不是有效数字')

  const parsed = Number(raw.replaceAll(',', ''))

  if (!Number.isFinite(parsed) || (integer && !Number.isSafeInteger(parsed)))
    throw Error('数据列超出范围')

  return parsed
}

export function parseTable(content: string) {
  const rows: string[][] = parse(content, { bom: true, skip_empty_lines: true })

  if (!rows.length) return

  const header = rows[0].map((field) => field.trim().toLowerCase())

  const group = (Object.keys(dimension) as Group[]).find((key) =>
    dimension[key].includes(header[0]),
  )

  if (!group) return

  const pageColumn = header.findIndex((key) => dimension.pages.includes(key))
  const queryColumn = header.findIndex((key) => dimension.queries.includes(key))

  const pairs =
    pageColumn >= 0 && queryColumn >= 0
      ? new Map<string, Map<string, Metric>>()
      : undefined

  if (pairs && Math.max(pageColumn, queryColumn) !== 1)
    throw Error('联合表前两列应为网页和查询')

  const clicks = header.findIndex((key) =>
    ['clicks', '点击次数', '点击量'].includes(key),
  )

  const impressions = header.findIndex((key) =>
    ['impressions', '展示次数', '曝光次数', '展示量', '展现次数'].includes(key),
  )

  const position = header.findIndex((key) =>
    ['position', 'average position', '排名', '平均排名'].includes(key),
  )

  if (clicks < 0 || impressions < 0 || position < 0)
    throw Error('请导出单个时间段，保留点击、曝光和平均排名列')

  const values = new Map<string, Metric>()

  for (const row of rows.slice(1)) {
    const key = row[0].trim()

    if (!key || values.has(key) || (pairs && !row[1].trim()))
      throw Error('CSV 维度为空或重复')

    const views = number(row[impressions], true)
    const rank = row[position].trim()

    const metric = {
      clicks: number(row[clicks], true),
      impressions: views,
      position:
        views && rank && !['-', '—', '~'].includes(rank)
          ? number(rank, false) || null
          : null,
    }

    if (pairs)
      addPair(pairs, row[pageColumn].trim(), row[queryColumn].trim(), metric)
    else values.set(key, metric)
  }

  return { group, values, pairs }
}

export async function readFolder(folder: string, urls: string[]) {
  const tables: Partial<Record<Group, Map<string, Metric>>> = {}
  let pairs: Period['pairs']

  for (const entry of await readdir(folder, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.csv')) continue

    const table = parseTable(await readFile(join(folder, entry.name), 'utf8'))

    if (!table) continue
    if (table.pairs) {
      if (pairs) throw Error('同一目录有重复的联合表')

      pairs = new Map([...table.pairs].filter(([page]) => urls.includes(page)))

      if (table.pairs.size && !pairs.size)
        throw Error('联合表未匹配任何公开网址')

      continue
    }
    if (tables[table.group])
      throw Error('同一目录有重复的数据表，请每期单独解压')

    tables[table.group] = table.values
  }

  const days = tables.day

  if (!days || !tables.pages || !tables.queries)
    throw Error('缺少日期、网页或查询表，请使用解压后的 Google 效果导出目录')

  const dates = [...days.keys()].sort()

  if (
    dates.length !== 28 ||
    dates.some(
      (date, i) =>
        !z.iso.date().safeParse(date).success || date !== shift(dates[0], i),
    )
  )
    throw Error('日期表需要连续 28 天，使用每日粒度')

  const result = period(dates[27])

  let clicks = 0,
    impressions = 0,
    rankSum = 0

  let complete = true

  for (const metric of days.values()) {
    clicks += metric.clicks
    impressions += metric.impressions

    if (metric.impressions && metric.position === null) complete = false

    rankSum += (metric.position ?? 0) * metric.impressions
  }

  result.total = {
    clicks,
    impressions,
    position: complete && impressions ? rankSum / impressions : null,
  }
  result.pages = new Map(
    [...tables.pages].filter(([url]) => urls.includes(url)),
  )
  result.queries = tables.queries
  result.pairs = pairs

  if (tables.devices) result.devices = tables.devices
  if (tables.countries) result.countries = tables.countries

  if (tables.pages.size && !result.pages.size)
    throw Error('网页表未匹配任何公开网址，请检查站点和导出筛选条件')

  return result
}

export async function readCsv(
  folder: string,
  urls: string[],
  previousFolder?: string,
): Promise<SearchData> {
  const current = await readFolder(folder, urls)

  const previous = previousFolder
    ? await readFolder(previousFolder, urls)
    : undefined

  if (previous && shift(previous.endDate, 1) !== current.startDate)
    throw Error('前后两期须相邻且不重叠')

  return { current, previous, errors: [], inspections: [] }
}
