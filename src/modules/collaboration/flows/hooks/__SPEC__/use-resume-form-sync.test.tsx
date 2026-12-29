// @vitest-environment jsdom
import { renderHook, act } from '@testing-library/react'
import { useForm } from 'react-hook-form'
import { expect, it, vi } from 'vitest'
import { registerRichTextSession } from '@/modules/resume/application/document/rich-text-session'
import useResumeStore from '@/modules/resume/store/form'
import {
  preserveRichText,
  useResumeFormSync,
} from '../collab/use-resume-form-sync'

it('镜像已更新、RHF 仍读旧值时修改公司，只写普通字段', () => {
  const old = { items: [{ entryId: 'a', companyName: '原', workInfo: '旧' }] }
  const latest = { items: [{ ...old.items[0], workInfo: '最新' }] }

  const release = registerRichTextSession({
    resumeId: 'r',
    flush: vi.fn(),
    disconnect: vi.fn(),
    end: vi.fn(),
  })

  const update = vi.fn()
  const previous = useResumeStore.getState()

  useResumeStore.setState({
    currentResumeId: 'r',
    updateFormFields: update,
    work_experience: latest as unknown as typeof previous.work_experience,
  })

  const hook = renderHook(() => {
    const form = useForm({ defaultValues: old })

    useResumeFormSync(form, 'work_experience', old, {
      items: { append: vi.fn(), remove: vi.fn() },
    })

    return form
  })

  try {
    act(() => hook.result.current.setValue('items.0.companyName', '新'))
    expect(update).toHaveBeenCalledOnce()

    const [section, next, ops, options] = update.mock.calls[0]

    expect(section).toBe('work_experience')
    expect(next.items[0]).toMatchObject({ workInfo: '最新', companyName: '新' })
    expect(ops).toHaveLength(1)
    expect(ops[0].path.at(-1)).toBe('companyName')
    expect(options).toEqual({ skipRichTextSync: true })

    act(() => hook.result.current.setValue('items', []))

    const [, cleared, removals, deletionOptions] = update.mock.calls[1]

    expect(cleared.items).toEqual([])

    expect(removals).toContainEqual(
      expect.objectContaining({ kind: 'arrayDeleteAt', entryId: 'a' }),
    )

    expect(deletionOptions).toEqual({ skipRichTextSync: false })
  } finally {
    hook.unmount()
    release()
    useResumeStore.setState(previous, true)
  }
})

it('经历重排按身份匹配，整段富文本不由表单覆盖', () => {
  const next = preserveRichText(
    'work_experience',
    {
      items: [
        { entryId: 'a', workInfo: 'A' },
        { entryId: 'b', workInfo: 'B' },
      ],
    },
    {
      items: [
        { entryId: 'b', workInfo: 'old' },
        { entryId: 'a', workInfo: 'old' },
      ],
    },
  )

  expect(next.items).toEqual([
    { entryId: 'b', workInfo: 'B' },
    { entryId: 'a', workInfo: 'A' },
  ])

  expect(
    preserveRichText('self_evaluation', { content: '最新' }, { content: '旧' }),
  ).toEqual({ content: '最新' })
})
