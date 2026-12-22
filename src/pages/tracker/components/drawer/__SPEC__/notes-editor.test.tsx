// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test } from 'vitest'
import { SimpleEditor } from '@/components/tiptap-templates/simple/simple-editor'
import { NotesEditor } from '../workflow-notes-editor/notes-editor'

test('默认富文本仍显示完整工具栏', async () => {
  render(<SimpleEditor content='<p>默认内容</p>' />)

  expect(await screen.findByRole('button', { name: '撤销' })).toBeVisible()
  expect(screen.getByRole('button', { name: '重做' })).toBeVisible()
  expect(screen.getByText('默认内容')).toBeVisible()
})

test('备注连续两次放大、收起都保留同一正文编辑器和按钮焦点', async () => {
  // jsdom 没有文本 Range 布局，ProseMirror 聚焦时会查询光标位置。
  Range.prototype.getClientRects ??= () => document.body.getClientRects()
  Range.prototype.getBoundingClientRect ??= () => new DOMRect()

  const user = userEvent.setup()

  render(<NotesEditor label='阶段备注' content='<p>阶段原文</p>' />)

  const editor = await screen.findByLabelText('正文编辑区')

  for (let i = 0; i < 2; i++) {
    const trigger = screen.getByRole('button', { name: '放大编辑' })

    if (i === 0) await user.click(trigger)
    else await user.keyboard('{Enter}')

    const dialog = await screen.findByRole('dialog', { name: '阶段备注' })

    expect(within(dialog).getByLabelText('正文编辑区')).toBe(editor)
    expect(within(dialog).getByText('阶段原文')).toBeVisible()
    expect(within(dialog).getByRole('button', { name: '撤销' })).toBeVisible()
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByLabelText('正文编辑区')).toBe(editor)

    await waitFor(() =>
      expect(screen.getByRole('button', { name: '放大编辑' })).toHaveFocus(),
    )
  }
})
