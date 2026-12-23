// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react'
import { useForm } from 'react-hook-form'
import { afterEach, expect, it, vi } from 'vitest'
import { useFormRemoteSync } from '../use-form-remote-sync'
import {
  applyRemoteFormSyncPlan,
  planRemoteFormSync,
} from '@/modules/resume/application/document/form-remote-sync'
import { getActiveTextField } from '../collab/focus-registry'

function Fields({ value }: { value: string }) {
  const form = useForm({ defaultValues: { summary: '项目开发' } })

  const syncing = useFormRemoteSync(
    form,
    { summary: value },
    {},
    {
      sectionKey: 'project',
      classify: () => 'freeText',
      getActiveField: getActiveTextField,
    },
  )

  return (
    <>
      <input {...form.register('summary')} />
      <button
        onClick={() => {
          if (!syncing.current) form.setValue('summary', '本地编辑')
        }}
      >
        写入
      </button>
    </>
  )
}

afterEach(() => {
  vi.useRealTimers()
})

it('远端插入前缀后保留选区，写入期间阻止本地回传', () => {
  vi.useFakeTimers()

  const { rerender } = render(<Fields value='项目开发' />)
  const el = screen.getByRole<HTMLInputElement>('textbox')

  el.focus()
  el.setSelectionRange(2, 4)
  rerender(<Fields value='负责项目开发' />)
  act(() => screen.getByRole('button').click())
  expect(el).toHaveValue('负责项目开发')
  act(() => vi.advanceTimersToNextFrame())
  expect(el).toHaveFocus()
  expect([el.selectionStart, el.selectionEnd]).toEqual([4, 6])
  act(() => screen.getByRole('button').click())
  expect(el).toHaveValue('本地编辑')
})

it('连续更新时只恢复最后一帧，焦点已移走就不抢回', () => {
  vi.useFakeTimers()

  const { rerender } = render(<Fields value='项目开发' />)
  const el = screen.getByRole<HTMLInputElement>('textbox')

  el.focus()

  const restore = vi.spyOn(el, 'setSelectionRange')

  rerender(<Fields value='负责项目开发' />)
  rerender(<Fields value='参与项目开发' />)

  const button = screen.getByRole('button')

  button.focus()
  act(() => vi.advanceTimersToNextFrame())
  expect(restore).not.toHaveBeenCalled()
  expect(button).toHaveFocus()
  expect(getActiveTextField()).toBeNull()
})

it('只采集有名称的文本字段，不把日期或复选框当作光标来源', () => {
  render(
    <>
      <textarea name='note' />
      <input type='date' name='date' />
      <input type='checkbox' name='ok' />
    </>,
  )

  const note = screen.getByRole('textbox')

  note.focus()
  expect(getActiveTextField()).toEqual({ name: 'note', el: note })

  for (const input of document.querySelectorAll('input')) {
    input.focus()
    expect(getActiveTextField()).toBeNull()
  }
})

it('字段数组保留已有控件，逆序删除且追加不抢焦点，普通数组按长度选择增量更新', () => {
  const plan = planRemoteFormSync(
    {
      rows: [1, 2, 3],
      tags: [],
      languages: ['中', '英'],
      extras: [],
      style: { size: 12 },
    },
    {
      rows: [4],
      tags: ['样例'],
      languages: ['中', '法'],
      extras: [0],
      style: { size: 15 },
    },
    ['rows', 'tags'],
    ['style'],
  )

  const writer = { setValue: vi.fn() }
  const rows = { append: vi.fn(), remove: vi.fn() }
  const tags = { append: vi.fn(), remove: vi.fn() }

  applyRemoteFormSyncPlan(plan, writer, { rows, tags })
  expect(rows.remove.mock.calls).toEqual([[2], [1]])
  expect(tags.append).toHaveBeenCalledWith('样例', { shouldFocus: false })

  expect(
    writer.setValue.mock.calls.map(([path, value]) => [path, value]),
  ).toEqual([
    ['rows.0', 4],
    ['languages.1', '法'],
    ['extras', [0]],
    ['style', { size: 15 }],
  ])

  expect(writer.setValue).toHaveBeenCalledWith('rows.0', 4, {
    shouldDirty: false,
    shouldTouch: false,
    shouldValidate: false,
  })

  expect(() => applyRemoteFormSyncPlan(plan, writer)).toThrow(
    /adapter for "rows"/,
  )
})

it('按条目标识应用远端移动、编辑和删除，日期仍逐项比较', () => {
  const a = { entryId: 'a', duration: ['1', '2'] },
    b = { entryId: 'b' },
    c = { entryId: 'c' }

  const plan = planRemoteFormSync(
    { items: [a, b, c] },
    { items: [c, { ...a, duration: ['1', '3'] }] },
    ['items'],
    [],
    'edu_background',
  )

  const items = { append: vi.fn(), remove: vi.fn(), move: vi.fn() }
  const writer = { setValue: vi.fn() }

  applyRemoteFormSyncPlan(plan, writer, { items })
  expect(items.remove).toHaveBeenCalledWith(1)
  expect(items.move).toHaveBeenCalledWith(1, 0)

  expect(writer.setValue.mock.calls.map((args) => args.slice(0, 2))).toEqual([
    ['items.0.duration.1', '3'],
  ])
})
