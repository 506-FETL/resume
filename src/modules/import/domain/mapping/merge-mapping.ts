import {
  normalizeImportLines,
  type ImportMapping,
  type SourceSpan,
} from '../../../../../supabase/functions/shared/resume-import-contract'
import { readSectionHeading } from '../sections'
import { textToResumeHtml } from '../text'
import type { ResumeParseResult } from '../types'
import {
  appendMissingText as appendUnique,
  compact,
  dateValue,
  entryFields,
  preferSourceField,
} from './source-fields'

/** 合并入口已按原文验证的映射；不完整的 AI 结果不能清空本地字段。 */
export function mergeImportMapping(
  toText: (value: string) => string,
  createEntryId: () => string,
  text: string,
  local: ResumeParseResult,
  mapping: ImportMapping,
): ResumeParseResult {
  const appendMissingText = appendUnique.bind(null, toText)
  const lines = normalizeImportLines(text)

  const content = structuredClone(local.content)
  const sources = structuredClone(local.sources ?? { entries: {} })
  const covered: string[] = []
  const originals = Object.entries(sources.entries)

  const headers = new Map(
    originals.map(([id, source]) => [source.headerLine, { id, source }]),
  )

  const assigned = new Map<number, number | 'text'>()

  const entries = mapping.entries.filter((entry) => {
    const titleLine = entry.fields.title!.line

    return !originals.some(
      ([, source]) =>
        source.headerLine !== titleLine &&
        source.bodyLines.includes(titleLine) &&
        source.continuationLines.some((line) => line < titleLine) &&
        !entry.fields.startDate &&
        !entry.fields.endDate,
    )
  })

  const sourceBodyLine = (line: string) =>
    readSectionHeading(line)?.inlineText ?? line

  // 模型标出的范围不能跨过本地已经识别出的另一条经历。
  for (const entry of entries) {
    const titleLine = entry.fields.title!.line
    const source = headers.get(titleLine)?.source

    for (let line = entry.start; line <= entry.end; line++) {
      if (!source || titleLine === line || source.bodyLines.includes(line))
        assigned.set(line, titleLine)
    }
  }

  for (const section of mapping.sections) {
    if (section.section === 'job_intent') continue

    for (let line = section.start; line <= section.end; line++)
      assigned.set(line, 'text')
  }

  for (const [entryId, source] of originals) {
    const kept = source.bodyLines.filter(
      (line) => !assigned.has(line) || assigned.get(line) === source.headerLine,
    )

    if (kept.length === source.bodyLines.length) continue

    const row = (
      content[source.section].items as unknown as Record<string, unknown>[]
    ).find((row) => row.entryId === entryId)

    if (!row) continue

    const infoKey = entryFields[source.section][3]

    source.bodyLines = kept
    row[infoKey] = textToResumeHtml(
      source.bodyLines
        .map((line) => sourceBodyLine(lines[line]))
        .filter(Boolean)
        .join('\n'),
    )
  }

  const fieldText = (span?: SourceSpan) =>
    span ? lines[span.line].slice(span.start, span.end) : ''

  for (const key of ['name', 'email', 'phone'] as const) {
    const value = fieldText(mapping.basics[key])

    if (!content.basics[key]) content.basics[key] = value
    if (value === content.basics[key]) covered.push(value)
  }

  for (const [key, target] of [
    ['city', 'intentionalCity'],
    ['jobTitle', 'jobIntent'],
  ] as const) {
    const value = fieldText(mapping.basics[key])

    if (!content.job_intent[target]) content.job_intent[target] = value
    if (value === content.job_intent[target]) covered.push(value)
  }

  for (const entry of entries) {
    const titleLine = entry.fields.title!.line

    const sourceMatch = headers.get(titleLine)
    const targetSection = sourceMatch?.source.section ?? entry.section

    const [titleKey, subtitleKey, durationKey, infoKey] =
      entryFields[targetSection]

    const title = fieldText(entry.fields.title)
    const subtitle = fieldText(entry.fields.subtitle)

    const duration = [
      fieldText(entry.fields.startDate),
      fieldText(entry.fields.endDate),
    ].map(dateValue)

    const rows = content[targetSection].items as unknown as Record<
      string,
      unknown
    >[]

    const existing = rows.find((row) => {
      if (sourceMatch) return row.entryId === sourceMatch.id
      if (sources.entries[String(row.entryId)]) return false

      // 无行号的记录只按同名、同一时间段合并。
      return (
        compact(String(row[titleKey])) === compact(title) &&
        (!row[subtitleKey] ||
          !subtitle ||
          compact(String(row[subtitleKey])) === compact(subtitle)) &&
        (row[durationKey] as string[]).every(
          (date, i) => !date || !duration[i] || dateValue(date) === duration[i],
        )
      )
    })

    const row: Record<string, unknown> = existing ?? {
      entryId: createEntryId(),
      hidden: false,
    }

    row[titleKey] = preferSourceField(
      String(row[titleKey] || ''),
      title,
      lines[titleLine],
    )
    row[subtitleKey] = preferSourceField(
      String(row[subtitleKey] || ''),
      subtitle,
      lines[entry.fields.subtitle?.line ?? titleLine],
    )
    row[durationKey] = duration.map(
      (date, i) => (row[durationKey] as string[] | undefined)?.[i] || date,
    )

    const degree = fieldText(entry.fields.degree)

    if (
      targetSection === 'edu_background' &&
      (!row.degree || row.degree === '不填')
    ) {
      row.degree =
        /^(初中|高中|中专|大专|本科|学士|硕士|博士|MBA|EMBA|其他)$/.test(degree)
          ? degree
          : '不填'
    }

    const bodyLines: number[] = []

    const details = lines
      .slice(entry.start, entry.end + 1)
      .map((line, offset) => {
        const sourceLine = entry.start + offset

        if (assigned.get(sourceLine) !== titleLine) return ''
        if (sourceLine !== titleLine) bodyLines.push(sourceLine)

        const spans = Object.values(entry.fields).filter(
          (span) =>
            span.line === sourceLine &&
            (span !== entry.fields.degree || degree === row.degree),
        )

        // 日期映射只包含两端，连接词仅在同一行的两个日期之间才属于时间范围。
        const { startDate, endDate } = entry.fields

        if (
          startDate?.line === sourceLine &&
          endDate?.line === sourceLine &&
          /^\s*[至到]\s*$/.test(line.slice(startDate.end, endDate.start))
        )
          spans.push({
            line: sourceLine,
            start: startDate.end,
            end: endDate.start,
          })

        // 当本地标题比模型抄出的字段更完整时，只剔除原文中实际重叠的片段。
        const chars = line.split('')

        for (const key of [titleKey, subtitleKey]) {
          const value = String(row[key] || '')
          const start = value ? line.indexOf(value) : -1

          if (
            start >= 0 &&
            spans.some(
              (span) => span.start < start + value.length && span.end > start,
            )
          )
            chars.fill('', start, start + value.length)
        }

        for (const span of spans) chars.fill('', span.start, span.end)

        const remaining = chars
          .join('')
          .replace(
            /(?:公司名称|公司|单位名称|单位|项目名称|项目名|职位|岗位|学校|专业|学历|起止时间|时间)\s*[:：]\s*(?=$|[|｜])/g,
            '',
          )

        const bodyLine = sourceBodyLine(remaining).replace(
          /^[\s|｜·,，:：;；—–~～-]+|[\s|｜·,，:：;；—–~～-]+$/g,
          '',
        )

        if (bodyLine || spans.length || readSectionHeading(line))
          covered.push(line)

        return bodyLine
      })
      .filter(Boolean)
      .join('\n')

    const html = textToResumeHtml(details)

    row[infoKey] = existing
      ? appendMissingText(String(row[infoKey] || ''), html)
      : html

    if (!existing) {
      rows.push(row)

      sources.entries[row.entryId as string] = {
        section: targetSection,
        start: entry.start,
        end: entry.end,
        headerLine: titleLine,
        bodyLines,
        continuationLines: [],
      }
    }
  }

  for (const section of mapping.sections) {
    // 职位只从明确标注的短字段填入，不能把整段求职意向当职位。
    if (section.section === 'job_intent') continue

    const body = lines
      .slice(section.start, section.end + 1)
      .map(sourceBodyLine)
      .filter(Boolean)
      .join('\n')

    if (section.section === 'self_evaluation') {
      content.self_evaluation.content = appendMissingText(
        content.self_evaluation.content,
        textToResumeHtml(body),
      )
    } else {
      content[section.section].description = appendMissingText(
        content[section.section].description,
        textToResumeHtml(body),
      )
    }

    covered.push(...lines.slice(section.start, section.end + 1))
  }

  const consumed = new Set(covered.map(compact).filter(Boolean))

  const unassignedText = local.unassignedText
    .split('\n')
    .filter((line) => {
      const normalized = compact(line)

      return normalized && !consumed.has(normalized)
    })
    .join('\n')

  return { content, unassignedText, warnings: [], sources }
}
