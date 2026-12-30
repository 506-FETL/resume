// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react'
import { useForm } from 'react-hook-form'
import { afterEach, expect, it, vi } from 'vitest'
import { useFormRemoteSync } from '../use-form-remote-sync'
import {
  applyRemoteFormSyncPlan,
  planRemoteFormSync,
} from '@/modules/resume/application/document/form-remote-sync'

function Fields({ value }: { value: string }) {
  const form = useForm({ defaultValues: { projectName: '项目开发' } })

  const syncing = useFormRemoteSync(
    form,
    { projectName: value },
    {},
    'project_experience',
  )

  return (
    <>
      <input {...form.register('projectName')} />
      <button
        onClick={() => {
          if (!syncing.current) form.setValue('projectName', '本地编辑')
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

it('聚焦期间不改动输入内容和选区，失焦后显示最新值', () => {
  const { rerender } = render(<Fields value='项目开发' />)
  const el = screen.getByRole<HTMLInputElement>('textbox')

  el.focus()
  el.setSelectionRange(2, 4)
  rerender(<Fields value='负责项目开发' />)
  rerender(<Fields value='参与项目开发' />)
  expect(el).toHaveValue('项目开发')
  expect([el.selectionStart, el.selectionEnd]).toEqual([2, 4])
  act(() => screen.getByRole('button').focus())
  expect(el).toHaveValue('参与项目开发')
  expect(screen.getByRole('button')).toHaveFocus()
})

it('输入中的本地编辑已同步，失焦不再写入旧的远端值', () => {
  const { rerender } = render(<Fields value='项目开发' />)
  const el = screen.getByRole<HTMLInputElement>('textbox')

  el.focus()
  rerender(<Fields value='远端编辑' />)
  act(() => screen.getByRole('button').click())
  rerender(<Fields value='本地编辑' />)
  act(() => el.blur())
  expect(el).toHaveValue('本地编辑')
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
