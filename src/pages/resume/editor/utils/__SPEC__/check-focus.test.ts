// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { CheckTarget } from '@/modules/optimization/domain/checks/types'
import { checkFormPath, focusCheckField } from '../check-focus'

const state = vi.hoisted(() => ({
  currentResumeId: 'resume',
  work_experience: {
    items: [{ entryId: 'b' }, { entryId: 'a', workDuration: ['2022', '2024'] }],
  },
  basics: { name: '读者', nation: '测试' },
}))

vi.mock('@/modules/resume/store/form', () => ({
  default: { getState: () => state },
}))

const target: CheckTarget = {
  section: 'work_experience',
  path: '/items/@a/workDuration/1',
  entryId: 'a',
  quote: '2024',
}

const host = document.createElement('div')
let stop: (() => void) | undefined

beforeEach(() => {
  vi.useFakeTimers()
  state.currentResumeId = 'resume'
  host.setAttribute('data-resume-check-workspace', '')
  document.body.append(host)

  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(0, 0, 120, 35),
  )
})

afterEach(() => {
  stop?.()
  host.remove()
  host.replaceChildren()
  vi.useRealTimers()
})

test('按条目身份重排路径，目标删除后不再使用旧下标', () => {
  expect(checkFormPath(target)).toBe('items.1.workDuration.1')
  expect(checkFormPath(target, { items: [{ entryId: 'b' }] })).toBeNull()
  expect(checkFormPath(target, { items: null })).toBeNull()
})

test('表单延迟出现时跳过已隐藏的副本，选中结束日期', async () => {
  stop = focusCheckField(target, true)
  vi.advanceTimersToNextFrame()

  const group =
    '<div data-editor-section="work_experience"><div data-form-field="items.1.workDuration"><input value="2022"><input value="至2024年"></div></div>'

  host.innerHTML = '<div inert>' + group + '</div>' + group
  await Promise.resolve()
  vi.advanceTimersToNextFrame()

  const end = host.querySelectorAll('input')[3]

  expect(document.activeElement).toBe(end)
  expect([end.selectionStart, end.selectionEnd]).toEqual([1, 5])
})

test('等待时切换简历或手动取消不能抢走焦点', () => {
  host.innerHTML =
    '<div data-editor-section="basics"><div data-form-field="name"><input></div></div>'

  const field: CheckTarget = { section: 'basics', path: '/name', quote: '读者' }

  stop = focusCheckField(field, false)
  state.currentResumeId = 'another'
  vi.advanceTimersToNextFrame()
  expect(document.activeElement).not.toBe(host.querySelector('input'))
  stop = focusCheckField(field, false)
  stop()
  vi.advanceTimersToNextFrame()
  expect(document.activeElement).not.toBe(host.querySelector('input'))
})

test('定位附加个人字段时展开折叠项，只选中原文命中的文字', () => {
  host.innerHTML =
    '<button data-extra-personal-fields aria-expanded="false"></button><section data-editor-section="basics" hidden></section>'

  const button = host.querySelector('button')!
  const section = host.querySelector('section')!

  button.addEventListener('click', () => {
    button.setAttribute('aria-expanded', 'true')
    section.hidden = false
    section.innerHTML =
      '<div data-form-field="nation"><input value="原文测试内容"></div>'
  })

  stop = focusCheckField(
    { section: 'basics', path: '/nation', quote: '测试' },
    false,
  )

  vi.advanceTimersToNextFrame()

  expect(button.getAttribute('aria-expanded')).toBe('true')

  const input = section.querySelector('input')!

  expect(document.activeElement).toBe(input)

  expect(input.value.slice(input.selectionStart!, input.selectionEnd!)).toBe(
    '测试',
  )
})

test('定位多行文本域时同样选中命中的原文片段', () => {
  host.innerHTML =
    '<section data-editor-section="basics"><div data-form-field="name"><textarea>第一行，读者需要核对这里</textarea></div></section>'

  stop = focusCheckField(
    { section: 'basics', path: '/name', quote: '读者' },
    true,
  )

  vi.advanceTimersToNextFrame()

  const textarea = host.querySelector('textarea')!

  expect(document.activeElement).toBe(textarea)

  expect(
    textarea.value.slice(textarea.selectionStart, textarea.selectionEnd),
  ).toBe('读者')
})

test('工具栏先出现时保持焦点，停止轮询后仍能等待富文本正文加载', async () => {
  host.innerHTML =
    '<input id="current"><section data-editor-section="work_experience"><div data-form-field="items.1.jobDescription"><div class="simple-editor-wrapper"><button>加粗</button></div></div></section>'

  const current = host.querySelector('input')!

  current.focus()

  stop = focusCheckField({ ...target, path: '/items/@a/jobDescription' }, false)
  vi.advanceTimersByTime(3000)
  expect(document.activeElement).toBe(current)

  const editor = document.createElement('div')

  editor.setAttribute('contenteditable', 'true')
  Object.defineProperty(editor, 'isContentEditable', { value: true })
  host.querySelector('.simple-editor-wrapper')!.append(editor)
  await Promise.resolve()
  vi.advanceTimersToNextFrame()

  expect(document.activeElement).toBe(editor)
})

test('等待展开期间条目被删除时中止定位，不误选接替旧下标的输入', () => {
  stop = focusCheckField(
    { ...target, path: '/items/@removed/workDuration/1' },
    false,
  )

  vi.advanceTimersToNextFrame()

  host.innerHTML =
    '<section data-editor-section="work_experience"><div data-form-field="items.1.workDuration"><input><input></div></section>'

  vi.advanceTimersToNextFrame()
  expect(host.contains(document.activeElement)).toBe(false)
})

test('无关界面更新不延长定位等待，超时后不再抢焦点', async () => {
  stop = focusCheckField(target, true)
  vi.advanceTimersByTime(2000)

  const toast = document.createElement('div')

  document.body.append(toast)
  await Promise.resolve()
  vi.advanceTimersByTime(600)
  toast.remove()

  host.innerHTML =
    '<section data-editor-section="work_experience"><div data-form-field="items.1.workDuration"><input><input></div></section>'

  await Promise.resolve()
  vi.advanceTimersToNextFrame()
  expect(host.contains(document.activeElement)).toBe(false)
})
