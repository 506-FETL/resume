import { parseCheckDate } from '../../lib/resume-checks/dates'
import {
  jobTerms,
  keywordPattern,
  uniqueTerms,
} from '../../lib/resume-checks/job-terms'

export type Finding = { title: string; detail: string }

function checkDates(text: string) {
  const dates = Array.from(
    text.matchAll(
      /(?<!\d)(?:19|20)\d{2}(?:年\d{1,2}月(?:\d{1,2}日)?|[./-]\d{1,2}(?!\d)(?:[./-]\d{1,2}(?!\d))?|年?)(?!\d)/g,
    ),
  )

  for (const [index, date] of dates.entries()) {
    const current = parseCheckDate(date[0])

    if (current.kind === 'invalid')
      return '请核对日期「' + date[0] + '」的月份和天数。'

    const next = dates[index + 1]

    if (!next || current.kind !== 'date') continue

    const end = parseCheckDate(next[0])
    const between = text.slice(date.index + date[0].length, next.index)

    if (
      /^[ \t]*(?:[-–—~～至到])[ \t]*$/.test(between) &&
      end.kind === 'date' &&
      current.min > end.max
    )
      return (
        '开始时间晚于结束时间，请核对「' + date[0] + between + next[0] + '」。'
      )
  }

  return dates.length ? '' : '未识别到年份。请为教育和工作经历补充起止年月。'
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
      detail: '未识别到常用邮箱或电话。请确认收件人能通过简历联系你。',
    })
  if (
    !/^[ \t#]*[【[]?(?:教[ \t]*育(?:背景|经历|信息|情况)?|学历|education)(?=[】\]:：\s]|$)/im.test(
      text,
    )
  )
    issues.push({
      title: '教育背景',
      detail:
        '未识别到教育标题。若岗位有学历要求，可单列学校、专业和毕业时间。',
    })
  if (
    !/^[ \t#]*[【[]?(?:(?:工作|实习|项目|校园|实践|任职|职业)(?:经历|经验|履历|背景)|(?:work |professional )?experience|projects?)(?=[】\]:：\s]|$)/im.test(
      text,
    )
  )
    issues.push({
      title: '经历标题',
      detail:
        '未识别到常见经历标题。可用“工作经历”或“项目经历”标出职责与成果。',
    })

  const date = checkDates(text)

  if (date) issues.push({ title: '经历日期', detail: date })

  const placeholder = text.match(
    /待填写|待补充|请填写|请输入|某某公司|X{2,12}(?:公司|大学|%|万元)|\[(?:姓名|公司名称|项目名称)\]|\bTODO\b/i,
  )

  if (placeholder)
    issues.push({
      title: '疑似占位内容',
      detail: '请确认「' + placeholder[0] + '」是否需要替换或删除。',
    })

  return issues
}

export function compareJob(resume: string, job: string, custom: string) {
  const terms = custom.trim()
    ? uniqueTerms(custom.split(/[,，、;；\n]+/).map((s) => s.trim()))
    : jobTerms(job).filter((term) => term.length <= 100)

  const lines = resume
    .split(/[\n。！？]+/)
    .map((line) => line.trim())
    .filter(Boolean)

  const hits: Finding[] = []
  const missing: string[] = []

  for (const term of terms.slice(0, 24)) {
    const pattern = keywordPattern(term)
    const detail = lines.find((line) => pattern.test(line))

    if (detail) hits.push({ title: term, detail })
    else missing.push(term)
  }

  return { hits, missing, total: terms.length }
}
