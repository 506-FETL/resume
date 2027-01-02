import { checkResume, compareJob } from './analyze'
import { frontend, internshipSample } from './examples'
import { appendItem, changes, jobItems, type ReportItem } from './findings'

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
const submit = document.getElementById('run')!
const delta = document.getElementById('job-changes')
const matchNote = document.getElementById('job-match-note')
const revision = document.getElementById('sample-revision')!

const sampleText = job
  ? '项目经历\n' + frontend.project
  : internshipSample(false)

let previous: Set<string> | undefined
let originalSample = false

function updateAction() {
  if (job) submit.textContent = previous ? '重新核对' : '查找关键词'
}

function resetReport() {
  report.hidden = true
  walkthrough.hidden = false
  warning.textContent = ''
  title.textContent = ''
  findings.replaceChildren()

  if (delta) delta.textContent = ''

  revision.hidden = true

  updateAction()

  for (const field of fields) {
    field.removeAttribute('aria-invalid')
    field.removeAttribute('aria-errormessage')
  }

  sample.disabled = Array.from(fields).some((field) => field.value.length > 0)
  clear.disabled = !sample.disabled
}

function clearEditor() {
  for (const field of fields) field.value = ''
  previous = undefined
  originalSample = false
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

function showReport(heading: string, items: ReportItem[]) {
  title.textContent = heading

  for (const item of items) appendItem(findings, item, resume)

  walkthrough.hidden = true
  revision.hidden = !originalSample
  report.hidden = false
  report.focus({ preventScroll: true })

  const box = report.getBoundingClientRect()

  if (box.top < 0 || box.bottom > window.innerHeight)
    title.scrollIntoView({ block: 'start' })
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
        : '这 5 项暂未发现问题',
      issues,
    )

    return
  }

  const custom = terms.value.trim()

  if (!custom && !job.value.trim())
    return invalid(job, '请填写职位描述或关键词。')
  if (!custom && job.value.length > 30000)
    return invalid(job, '职位描述超过 3 万字，请删减后再试。')
  if (custom.length > 1000)
    return invalid(terms, '关键词合计不能超过 1000 字。')

  const { hits, missing, total } = compareJob(resume.value, job.value, custom)

  if (!total)
    return invalid(
      terms,
      '没找到关键词，请直接输入想查的词，如 React、用户研究。',
    )
  if (total > 24) return invalid(terms, '一次最多查 24 个关键词。')

  const current = new Set(hits.map((hit) => hit.title))

  if (delta) delta.textContent = changes(previous, current)
  if (matchNote) matchNote.hidden = !hits.length

  previous = current
  updateAction()

  showReport(
    total + ' 个关键词中找到 ' + hits.length + ' 个',
    jobItems(hits, missing),
  )
}

sample.addEventListener('click', () => {
  originalSample = true
  resume.value = sampleText

  if (job) job.value = frontend.job

  resetReport()
  resume.focus()
})

document.getElementById('revise')!.addEventListener('click', () => {
  if (
    !originalSample ||
    resume.value !== sampleText ||
    (job && job.value !== frontend.job) ||
    terms?.value
  )
    return

  resume.value = job ? '项目经历\n' + frontend.rewrite : internshipSample(true)
  originalSample = false
  run()
})

editor.addEventListener('input', (event) => {
  originalSample = false

  if (event.target !== resume || !resume.value.trim()) previous = undefined

  resetReport()
})

submit.addEventListener('click', run)
document.getElementById('edit')!.addEventListener('click', () => resume.focus())

clear.addEventListener('click', () => {
  clearEditor()
  resume.focus()
})

window.addEventListener('pagehide', clearEditor)
clearEditor()
editor.disabled = false
