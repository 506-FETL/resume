// @vitest-environment jsdom
import type { Editor } from '@tiptap/react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, expect, test, vi } from 'vitest'
import { ExperienceSourceError } from '@/modules/experience/contracts/types'
import { EditorArchive } from '../editor-archive'
import { ExperienceUploadDialog } from '../../upload/dialog'

const { state, save, toast } = vi.hoisted(() => ({
  state: { generation: 1, ownerId: 'me', invalidate: vi.fn() },
  save: vi.fn(),
  toast: { info: vi.fn(), error: vi.fn(), success: vi.fn(), dismiss: vi.fn() },
}))

vi.mock('sonner', () => ({ toast }))

vi.mock('@/modules/experience/flows/sources', () => ({
  useExperienceSourcesStore: Object.assign(
    (select: (s: object) => unknown) => select(state),
    { getState: () => state },
  ),
}))

vi.mock('@/modules/experience/flows/upload/persist', () => ({
  persistExperienceUpload: save,
}))

const saved = { source: { id: 'archive', name: '项目复盘' }, versionId: 'v1' }
const unknown = new ExperienceSourceError('等待核对', 'no_receipt', 'unknown')

afterEach(() => {
  state.ownerId = 'me'
  save.mockReset()
  vi.clearAllMocks()
})

function Location() {
  const location = useLocation()

  return <output>{location.pathname + location.search}</output>
}

function editorEntry() {
  const editor = { getText: vi.fn(() => '  项目经历\n开发功能  ') }

  const { unmount } = render(
    <MemoryRouter>
      <EditorArchive
        editor={editor as unknown as Editor}
        fieldLabel='工作经历'
      />
      <Location />
    </MemoryRouter>,
  )

  return {
    button: screen.getByRole('button', { name: '存入职业档案' }),
    editor,
    unmount,
  }
}

async function click(name: string) {
  fireEvent.click(await screen.findByRole('button', { name }))
}

test('未登录或字段为空时不创建档案，输入法确认键不触发弹窗', () => {
  const { button, editor } = editorEntry()

  state.ownerId = ''
  fireEvent.click(button)
  expect(toast.error).toHaveBeenCalledWith('请先登录后使用职业档案。')
  state.ownerId = 'me'
  fireEvent.keyDown(button, { key: 'Enter', isComposing: true })
  expect(editor.getText).not.toHaveBeenCalled()
  editor.getText.mockReturnValue('   ')
  fireEvent.click(button)
  expect(toast.info).toHaveBeenCalled()
  expect(save).not.toHaveBeenCalled()
})

test('归档时锁定当前字段正文，未知结果核对复用原请求和提取内容，成功后定位已存版本', async () => {
  const { button, editor } = editorEntry()

  fireEvent.keyDown(button, { key: 'Enter' })

  const name = await screen.findByRole('textbox', { name: '资料名称' })

  expect(name).toHaveValue('工作经历')
  fireEvent.change(name, { target: { value: ' 项目复盘 ' } })
  editor.getText.mockReturnValue('之后的修改')

  save
    .mockImplementationOnce(async ({ onExtracted, onSaving }) => {
      onExtracted({ text: '已提取' })
      onSaving()

      throw unknown
    })
    .mockResolvedValueOnce(saved)

  await click('保存')
  await screen.findByText('保存结果尚未确认')
  expect(name).toBeDisabled()
  await click('核对并重试保存')
  await waitFor(() => expect(toast.success).toHaveBeenCalledOnce())

  expect(save.mock.calls[1][0]).toMatchObject({
    name: '项目复盘',
    operationId: save.mock.calls[0][0].operationId,
    text: '项目经历\n开发功能',
    extracted: { text: '已提取' },
  })

  expect(state.invalidate).toHaveBeenCalledWith('archive')
  act(() => toast.success.mock.calls[0][1].action.onClick())

  expect(
    screen.getByText('/experience?sourceId=archive&versionId=v1'),
  ).toBeInTheDocument()
})

test('明确失败后修改名称产生新请求，卸载后失败仍可从提示重试', async () => {
  const { button, unmount } = editorEntry()

  fireEvent.click(button)
  save.mockRejectedValueOnce(new Error('保存失败'))
  await click('保存')
  await screen.findByText('未能存入职业档案')

  const previous = save.mock.calls[0][0].operationId

  fireEvent.change(screen.getByLabelText('资料名称'), {
    target: { value: '第二份' },
  })

  expect(toast.dismiss).toHaveBeenCalledWith(previous)

  let reject!: (error: Error) => void

  save
    .mockReturnValueOnce(
      new Promise((_, fail) => {
        reject = fail
      }),
    )
    .mockResolvedValueOnce(saved)

  await click('保存')
  expect(save.mock.calls[1][0].operationId).not.toBe(previous)
  unmount()
  reject(unknown)
  await waitFor(() => expect(toast.error).toHaveBeenCalledOnce())
  toast.error.mock.calls[0][1].action.onClick()
  await waitFor(() => expect(save).toHaveBeenCalledTimes(3))

  expect(save.mock.calls[2][0].operationId).toBe(
    save.mock.calls[1][0].operationId,
  )
})

test('粘贴资料保存结果不明时只能核对原操作，成功后清空已提交正文并返回版本', async () => {
  const onComplete = vi.fn()
  const onOpenChange = vi.fn()

  render(
    <ExperienceUploadDialog
      open
      initialTab='paste'
      onComplete={onComplete}
      onOpenChange={onOpenChange}
    />,
  )

  const field = await screen.findByLabelText('资料内容')

  fireEvent.change(field, { target: { value: '资料内容一' } })

  save
    .mockRejectedValueOnce(unknown)
    .mockImplementationOnce(async ({ onSaving }) => {
      onSaving()

      return saved
    })

  await click('保存')
  await click('核对并重试保存')
  await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))

  expect(onComplete).toHaveBeenCalledWith([
    { sourceId: 'archive', name: '项目复盘', versionId: 'v1' },
  ])

  expect(save.mock.calls[1][0]).toMatchObject({
    operationId: save.mock.calls[0][0].operationId,
    mode: 'verify',
    target: 'create',
    text: '资料内容一',
  })

  expect(field).toHaveValue('')
})

test('多文件只重试失败项，按原选择顺序回传已成功的引用', async () => {
  const onComplete = vi.fn()
  const onOpenChange = vi.fn()

  render(
    <ExperienceUploadDialog
      open
      onComplete={onComplete}
      onOpenChange={onOpenChange}
    />,
  )

  const files = ['甲.txt', '乙.txt', '丙.txt'].map(
    (name) => new File([name], name, { type: 'text/plain' }),
  )

  fireEvent.change(document.querySelector('input[type=file]')!, {
    target: { files },
  })

  save.mockImplementation(async ({ file, extracted, onExtracted }) => {
    onExtracted({ name: file.name })

    if (file.name === '乙.txt' && !extracted) throw new Error('无法读取')

    return { source: { id: file.name, name: file.name }, versionId: 'v1' }
  })

  await click('保存')
  await waitFor(() => expect(onComplete).toHaveBeenCalledOnce())

  expect(
    onComplete.mock.calls[0][0].map((entry: { name: string }) => entry.name),
  ).toEqual(['甲.txt', '丙.txt'])

  expect(onOpenChange).not.toHaveBeenCalled()
  await click('保存')
  await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
  expect(save).toHaveBeenCalledTimes(4)

  expect(save.mock.calls[3][0]).toMatchObject({
    name: '乙.txt',
    mode: 'submit',
    target: 'create',
    extracted: { name: '乙.txt' },
  })
})
