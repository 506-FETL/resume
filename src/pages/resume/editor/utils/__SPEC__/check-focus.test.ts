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

vi.mock('@/store/resume/form', () => ({ default: { getState: () => state } }))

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
