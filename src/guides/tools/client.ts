import { checkResume, compareJob, type Finding } from './analyze'

const editor = document.querySelector<HTMLFieldSetElement>('.tool-editor')!
const resume = editor.querySelector<HTMLTextAreaElement>('#resume-text')!
const job = editor.querySelector<HTMLTextAreaElement>('#job-text')
const terms = editor.querySelector<HTMLInputElement>('#terms')

const fields = editor.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
  'input,textarea',
)

const sample = editor.querySelector<HTMLButtonElement>('#sample')!
const clear = editor.querySelector<HTMLButtonElement>('#clear')!
const warning = document.getElementById('tool-error')!
const walkthrough = document.getElementById('walkthrough')!
const report = document.getElementById('report')!
const title = document.getElementById('report-title')!
const findings = report.querySelector('dl')!
const summary = document.getElementById('summary')!

function resetReport() {
  report.hidden = true
  walkthrough.hidden = false
  warning.textContent = ''
  title.textContent = ''
  findings.replaceChildren()
  summary.textContent = ''

  for (const field of fields) {
    field.removeAttribute('aria-invalid')
    field.removeAttribute('aria-errormessage')
  }

  sample.disabled = Array.from(fields).some((field) => field.value.length > 0)
  clear.disabled = !sample.disabled
}

function clearEditor() {
  for (const field of fields) field.value = ''
  resetReport()
}

function invalid(
  field: HTMLTextAreaElement | HTMLInputElement,
  message: string,
) {
  field.after(warning)
  warning.textContent = message
  field.setAttribute('aria-errormessage', warning.id)
  field.setAttribute('aria-invalid', 'true')
  field.focus()
}

function showReport(heading: string, items: Finding[], note: string) {
  title.textContent = heading

  for (const item of items) {
    const term = document.createElement('dt')
    const evidence = document.createElement('dd')

    term.textContent = item.title
    evidence.textContent = item.detail
    findings.append(term, evidence)
  }

  summary.textContent = note
  walkthrough.hidden = true
  report.hidden = false
  report.focus({ preventScroll: true })

  if (report.offsetHeight > window.innerHeight)
    title.scrollIntoView({ block: 'start' })
  else report.scrollIntoView({ block: 'nearest' })
}

function run() {
  resetReport()

  const text = resume.value.trim()

  if (!text) return invalid(resume, '请先粘贴简历正文。')
  if (text.length > 30000)
    return invalid(resume, '简历超过 3 万字，请分段检查。')

  if (!job || !terms) {
    const issues = checkResume(text)

    showReport(
      issues.length
        ? '有 ' + issues.length + ' 项需要核对'
        : '五项检查未发现明显问题',
      issues,
      issues.length
        ? '修改后可再次检查。若使用了其他标题，请对照原文自行确认。'
        : '请再核对联系方式是否有效，以及项目描述是否符合实际。',
    )

    return
  }

  const custom = terms.value.trim()

  if (!custom && !job.value.trim())
    return invalid(job, '请粘贴职位描述，或指定要对照的关键词。')
  if (!custom && job.value.length > 30000)
    return invalid(job, '职位描述超过 3 万字，请只保留岗位职责和要求。')
  if (custom.length > 1000)
    return invalid(terms, '指定关键词请控制在 1000 字以内。')

  const { hits, missing, total } = compareJob(text, job.value, custom)

  if (!total)
    return invalid(
      terms,
      '没有提取到关键词，请指定技能或工作内容，例如 React、用户研究。',
    )
  if (total > 24) return invalid(terms, '请将指定关键词减少到 24 个以内。')

  const items: Finding[] = []

  if (missing.length)
    items.push({ title: '简历中未出现', detail: missing.join('、') })

  const quotes = new Map<string, string[]>()

  for (const hit of hits) {
    const labels = quotes.get(hit.detail) ?? []

    labels.push(hit.title)
    quotes.set(hit.detail, labels)
  }

  for (const [detail, labels] of quotes)
    items.push({ title: labels.join('、'), detail })

  showReport(
    total + ' 个关键词中找到 ' + hits.length + ' 个',
    items,
    missing.length
      ? '确认是否用其他说法描述过这些经历。只补充你实际做过的内容。'
      : '关键词均已出现，请对照原句核实职责和成果。',
  )
}

sample.addEventListener('click', () => {
  if (job) {
    resume.value = '项目经历\n用 React 搭建内部组件库，为表单控件编写回归脚本。'
    job.value = '熟悉 React，有组件库和自动化测试经验。'
  } else {
    resume.value =
      '林晓  lin@example.com\n教育背景\n2022.09 — 2026.06  本科 · 新闻学\n实习经历\n2025.07 — 2025.03  某某公司 · 运营实习生\n整理活动反馈，参与下次选题。'
  }

  resetReport()
  resume.focus()
})

editor.addEventListener('input', resetReport)
document.getElementById('run')!.addEventListener('click', run)
document.getElementById('edit')!.addEventListener('click', () => resume.focus())

clear.addEventListener('click', () => {
  clearEditor()
  resume.focus()
})

window.addEventListener('pagehide', clearEditor)
clearEditor()
editor.disabled = false
