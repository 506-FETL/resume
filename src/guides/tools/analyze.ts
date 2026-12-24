import { parseCheckDate } from '../../modules/optimization/domain/checks/dates'
import {
  jobTerms,
  keywordPattern,
  uniqueTerms,
} from '../../modules/optimization/domain/checks/job-terms'

export type Finding = { title: string; detail: string }

export type KeywordHit = Finding & { offset: number; index: number }

function checkDates(text: string) {
  const dates = Array.from(
    text.matchAll(
      /(?<!\d)(?:19|20)\d{2}(?:年\d{1,2}月(?:\d{1,2}日)?|[./-]\d{1,2}(?!\d)(?:[./-]\d{1,2}(?!\d))?|年?)(?!\d)/g,
    ),
  )

  for (const [index, date] of dates.entries()) {
    const current = parseCheckDate(date[0])

    if (current.kind === 'invalid')
      return '“' + date[0] + '”不是有效日期，请核对月份和天数。'

    const next = dates[index + 1]

    if (!next || current.kind !== 'date') continue

    const end = parseCheckDate(next[0])
    const between = text.slice(date.index + date[0].length, next.index)

    if (
      /^[ \t]*(?:[-–—~～至到])[ \t]*$/.test(between) &&
      end.kind === 'date' &&
      current.min > end.max
    )
      return '“' + date[0] + between + next[0] + '”的开始时间晚于结束时间。'
  }

  return dates.length ? '' : '没找到年份，请补上就读或任职的起止年月。'
}

export function checkResume(text: string) {
  const issues: Finding[] = []
  const email = /[\w.+-]{1,64}@[\w-]{1,63}(?:\.[\w-]{1,63})+/.test(text)

  const phone =
    /(?<!\d)1[3-9]\d[ -]?\d{4}[ -]?\d{4}(?!\d)|(?:电话|手机|tel|phone|\+)[ ：:]*[\d(][\d ()-]{5,18}\d/i.test(
      text,
    )

  if (!email && !phone)
    issues.push({
      title: '联系方式',
      detail: '没找到邮箱或电话，请检查是否漏填。',
    })
  if (
    !/^[ \t#]*[【[]?(?:教[ \t]*育(?:背景|经历|信息|情况)?|学历|education)(?=[】\]:：\s]|$)/im.test(
      text,
    )
  )
    issues.push({
      title: '教育背景',
      detail: '没找到教育栏目。可以在学校和专业上方加上“教育背景”。',
    })
  if (
    !/^[ \t#]*[【[]?(?:(?:工作|实习|项目|校园|实践|任职|职业)(?:经历|经验|履历|背景)|(?:work |professional )?experience|projects?)(?=[】\]:：\s]|$)/im.test(
      text,
    )
  )
    issues.push({
      title: '经历标题',
      detail: '没找到经历栏目。可以用“工作经历”“实习经历”或“项目经历”作标题。',
    })

  const date = checkDates(text)

  if (date) issues.push({ title: '经历日期', detail: date })

  const placeholder = text.match(
    /待填写|待补充|请填写|请输入|某某公司|X{2,12}(?:公司|大学|%|万元)|\[(?:姓名|公司名称|项目名称)\]|\bTODO\b/i,
  )

  if (placeholder)
    issues.push({
      title: '疑似占位内容',
      detail: '“' + placeholder[0] + '”可能是模板里留下的文字，请核对。',
    })

  return issues
}

export function compareJob(resume: string, job: string, custom: string) {
  const terms = custom.trim()
    ? uniqueTerms(custom.split(/[,，、;；\n]+/).map((s) => s.trim()))
    : jobTerms(job).filter((term) => term.length <= 100)

  const lines = Array.from(resume.matchAll(/[^\n。！？]+/g), (line) => ({
    detail: line[0].trim(),
    offset: line.index + line[0].length - line[0].trimStart().length,
  }))

  const hits: KeywordHit[] = []
  const missing: string[] = []

  for (const term of terms.slice(0, 24)) {
    const pattern = keywordPattern(term)
    const line = lines.find((line) => pattern.test(line.detail))

    if (line)
      hits.push({ title: term, ...line, index: line.detail.search(pattern) })
    else missing.push(term)
  }

  return { hits, missing, total: terms.length }
}
