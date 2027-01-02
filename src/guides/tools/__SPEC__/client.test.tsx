// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/dom'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, test, vi } from 'vitest'
import { Tool } from '../pages'

async function loadEditor(job = true) {
  vi.resetModules()
  document.body.innerHTML = renderToStaticMarkup(<Tool job={job} />)

  const listeners = vi.spyOn(window, 'addEventListener')

  await import('../client')

  for (const [event, callback] of listeners.mock.calls) {
    if (event === 'pagehide')
      dispose = () => window.removeEventListener(event, callback)
  }

  return screen.getByLabelText<HTMLTextAreaElement>('简历正文')
}

let dispose: () => void

afterEach(() => {
  dispose?.()
  document.body.replaceChildren()
})

function click(name: string | RegExp) {
  fireEvent.click(screen.getByRole('button', { name }))
}

function input(field: HTMLElement, value: string) {
  fireEvent.input(field, { target: { value } })
}

test('在空表单和过长字段旁显示原因，输入后清除错误，不生成旧报告', async () => {
  const resume = await loadEditor()
  const job = screen.getByLabelText(/职位描述/)
  const keywords = screen.getByLabelText(/指定关键词/)

  const invalid = (field: HTMLElement, message: string) => {
    click('查找关键词')
    expect(field).toHaveFocus()
    expect(field).toHaveAttribute('aria-invalid', 'true')
    expect(field).toHaveAttribute('aria-errormessage', 'tool-error')
    expect(screen.getByRole('alert')).toHaveTextContent(message)
    expect(screen.queryByRole('region')).toBeNull()
  }

  invalid(resume, '请先粘贴')
  input(resume, '字'.repeat(30001))
  invalid(resume, '简历超过 3 万字')
  input(resume, '内容')
  expect(resume).not.toHaveAttribute('aria-invalid')
  invalid(job, '请填写职位描述')
  input(job, '字'.repeat(30001))
  invalid(job, '职位描述超过 3 万字')
  input(job, '负责 熟悉')
  invalid(keywords, '没找到关键词')
  input(keywords, '字'.repeat(1001))
  invalid(keywords, '不能超过 1000 字')
  input(keywords, Array.from({ length: 25 }, (_, i) => '技能' + i).join('，'))
  invalid(keywords, '最多查 24 个关键词')
  click('清空')
  expect(resume).toHaveValue('')
  expect(job).toHaveValue('')
  expect(keywords).toHaveValue('')
  expect(screen.getByRole('button', { name: '清空' })).toBeDisabled()
})

test('仅在有字面命中时说明否定句也会计入', async () => {
  const resume = await loadEditor()
  const keywords = screen.getByLabelText(/指定关键词/)
  const note = screen.getByText(/否定句/)

  expect(note).not.toBeVisible()
  input(resume, '还不会 Java')
  input(keywords, 'Java')
  click('查找关键词')
  expect(note).toBeVisible()
  input(keywords, 'Rust')
  click('查找关键词')
  expect(note).not.toBeVisible()
})

test('同句多个命中合并高亮，定位保留原文偏移，改关键词后清掉上次对照', async () => {
  const resume = await loadEditor()
  const keywords = screen.getByLabelText(/指定关键词/)
  const line = '用 React 开发组件库'

  input(resume, '项目经历。\n  ' + line + '。')
  input(keywords, '组件库，React，组件，Java')
  click('查找关键词')

  const report = screen.getByRole('region', { name: '4 个关键词中找到 3 个' })

  expect(report).toHaveFocus()
  expect(report).toHaveTextContent('Java')

  expect(
    Array.from(report.querySelectorAll('mark'), (m) => m.textContent),
  ).toEqual(['React', '组件库'])

  click(/定位原句/)
  expect(resume).toHaveFocus()

  expect(resume.value.slice(resume.selectionStart, resume.selectionEnd)).toBe(
    line,
  )

  input(resume, '用 Java 开发组件库')
  click('重新核对')
  expect(report).toHaveTextContent('新增：Java 不再出现：React')
  click('重新核对')
  expect(report).toHaveTextContent('出现的关键词没有变化')
  input(keywords, 'Java')
  click('查找关键词')
  expect(report).not.toHaveTextContent('上次')
  click('返回修改')
  expect(resume).toHaveFocus()
  window.dispatchEvent(new Event('pagehide'))
  expect(report).not.toBeVisible()
  expect(resume).toHaveValue('')
  expect(keywords).toHaveValue('')
})

test('示例改写后核对新增命中，用户自行改写后不再提供示例覆盖', async () => {
  const resume = await loadEditor()

  click('填入示例')
  expect(resume).toHaveFocus()
  expect(screen.getByRole('button', { name: '填入示例' })).toBeDisabled()

  const title = document.getElementById('report-title')!
  const scroll = vi.spyOn(title, 'scrollIntoView')

  vi.spyOn(
    document.getElementById('report')!,
    'getBoundingClientRect',
  ).mockReturnValue(new DOMRect(0, -1, 300, 300))

  click('查找关键词')
  expect(scroll).toHaveBeenCalledWith({ block: 'start' })
  expect(title).toHaveTextContent('3 个关键词中找到 2 个')
  click('用改写示例复查')
  expect(title).toHaveTextContent('3 个关键词中找到 3 个')
  expect(screen.getByText('新增：自动化测试')).toBeVisible()
  input(resume, '自己的内容')
  click('重新核对')
  expect(screen.queryByRole('button', { name: '用改写示例复查' })).toBeNull()
  expect(resume).toHaveValue('自己的内容')
})

test('简历检查示例从日期和占位问题切换到通过状态', async () => {
  await loadEditor(false)
  click('填入示例')
  click('检查简历')

  const report = screen.getByRole('region', { name: '有 2 项需要核对' })

  expect(report).toHaveTextContent('经历日期')
  expect(report).toHaveTextContent('疑似占位内容')
  click('用更正示例复查')
  expect(report).toHaveAccessibleName('这 5 项暂未发现问题')
  expect(report.querySelectorAll('dd')).toHaveLength(0)
})
