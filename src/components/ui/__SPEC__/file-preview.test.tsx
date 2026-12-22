// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { it, expect, vi } from 'vitest'
import { FilePreview } from '../file-preview'

it('图片显示上传状态，文件名过长时保留移除按钮的完整名称和文件 ID', () => {
  const onRemove = vi.fn()
  const name = 'abcdefghijklmnopqrst.PDF'

  const { rerender, container } = render(
    <FilePreview
      onRemove={onRemove}
      files={[
        {
          id: '1',
          name: '头像',
          type: 'image/png',
          url: 'blob:avatar',
          isUploading: true,
        },
        { id: '2', name, type: 'application/pdf', url: 'blob:pdf' },
      ]}
    />,
  )

  expect(screen.getByRole('img', { name: '头像' })).toHaveAttribute(
    'src',
    'blob:avatar',
  )

  expect(screen.getByRole('status', { name: '正在上传' })).toBeInTheDocument()
  expect(screen.getByText('abcdefghijklmno...')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Remove ' + name }))
  expect(onRemove).toHaveBeenCalledExactlyOnceWith('2')
  rerender(<FilePreview files={[]} />)
  expect(container).toBeEmptyDOMElement()
})

it.each([
  ['稿件.docx', 'application/msword', 'DOC'],
  ['数据.xls', 'application/vnd.ms-excel', 'SPREADSHEET'],
  ['readme.md', '', 'MD'],
  ['main.ts', 'application/octet-stream', 'TS'],
  ['数据.json', 'application/json', 'JSON'],
  ['短片.mov', 'video/quicktime', 'QUICKTIM'],
  ['录音.mp3', 'audio/mpeg', 'MPEG'],
  ['备份.zip', 'application/x-zip-compressed', 'ZIP-COMP'],
  ['无扩展名', '', 'FILE'],
])('根据 MIME 或扩展名展示 %s 的格式', (name, type, label) => {
  render(<FilePreview files={[{ id: '1', name, type, url: 'blob:file' }]} />)
  expect(screen.getByText(label)).toBeInTheDocument()
  expect(screen.queryByRole('button')).toBeNull()
})
