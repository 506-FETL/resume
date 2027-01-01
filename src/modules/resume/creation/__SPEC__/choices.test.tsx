// @vitest-environment jsdom
import './draft-storage'
import { useCreationDraftStore } from '../draft-store'
import { render, screen, fireEvent } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { CreationChoices } from '../components/choose-step'
import ImportSource from '../components/import-source'

it('可改写简历就绪才出现岗位改写，空白入口不走示例', () => {
  const props = { go: vi.fn(), onBlank: vi.fn(), headingRef: { current: null } }
  const { rerender } = render(<CreationChoices {...props} hasResumes={false} />)

  expect(screen.queryByText('按岗位改写')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: /新建空白简历/ }))
  expect(props.onBlank).toHaveBeenCalledOnce()
  expect(props.go).not.toHaveBeenCalled()
  rerender(<CreationChoices {...props} hasResumes />)
  fireEvent.click(screen.getByRole('button', { name: /按岗位改写/ }))
  expect(props.go).toHaveBeenCalledWith('job')
})

it('文件和粘贴默认均仅在本机识别，在线选项可撤销', async () => {
  await useCreationDraftStore.getState().load('guest')

  const onImport = vi.fn()

  const { container } = render(
    <ImportSource online onImport={onImport} onCancel={vi.fn()} stage={null} />,
  )

  const file = new File(['content'], 'test.docx')
  const input = container.querySelector('input[type=file]')!
  const toggle = screen.getByRole('checkbox', { name: '使用在线辅助识别' })

  expect(toggle.getAttribute('aria-checked')).toBe('false')
  fireEvent.change(input, { target: { files: [file] } })
  expect(onImport).toHaveBeenLastCalledWith(false, file)
  fireEvent.click(toggle)
  fireEvent.change(input, { target: { files: [file] } })
  expect(onImport).toHaveBeenLastCalledWith(true, file)
  fireEvent.click(toggle)
  fireEvent.click(screen.getByRole('button', { name: '粘贴文字' }))
  fireEvent.change(screen.getByRole('textbox'), { target: { value: '张三' } })
  fireEvent.click(screen.getByRole('button', { name: '导入' }))
  expect(onImport).toHaveBeenLastCalledWith(false)
})
