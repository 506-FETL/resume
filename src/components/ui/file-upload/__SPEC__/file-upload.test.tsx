// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  FileUpload,
  FileUploadClear,
  FileUploadDropzone,
  FileUploadItem,
  FileUploadItemDelete,
  FileUploadItemMetadata,
  FileUploadItemPreview,
  FileUploadItemProgress,
  FileUploadList,
  FileUploadTrigger,
  useFileUpload,
} from '..'
import type { FileUploadProps } from '..'
import { getFileIcon } from '../file-icon'
import {
  FileVideoIcon,
  FileAudioIcon,
  FileTextIcon,
  FileCodeIcon,
  FileArchiveIcon,
  FileCogIcon,
  FileIcon,
} from 'lucide-react'

function Queue() {
  const files = useFileUpload((state) => Array.from(state.files.keys()))

  return (
    <FileUploadList>
      {files.map((file) => (
        <FileUploadItem key={file.name} value={file}>
          <FileUploadItemPreview />
          <FileUploadItemMetadata />
          <FileUploadItemProgress
            variant={
              file.name.endsWith('pdf')
                ? 'circular'
                : file.type.startsWith('image/')
                  ? 'fill'
                  : 'linear'
            }
          />
          <FileUploadItemDelete>移除{file.name}</FileUploadItemDelete>
        </FileUploadItem>
      ))}
    </FileUploadList>
  )
}

function Uploader(props: FileUploadProps) {
  return (
    <FileUpload multiple label='附件' {...props}>
      <FileUploadDropzone>
        <FileUploadTrigger>选择文件</FileUploadTrigger>
      </FileUploadDropzone>
      <Queue />
      <FileUploadClear>全部清空</FileUploadClear>
    </FileUpload>
  )
}

const pdf = new File(['a'], '履历.pdf', { type: 'application/pdf' })
const photo = new File(['b'], '头像.png', { type: 'image/png' })
const text = new File(['c'], '说明.txt', { type: 'text/plain' })

const choose = (...files: File[]) =>
  fireEvent.change(screen.getByLabelText('附件'), { target: { files } })

const frame = () => act(() => vi.advanceTimersToNextFrame())

beforeEach(() => {
  vi.useFakeTimers()

  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = vi.fn(() => 'blob:local')
      static revokeObjectURL = vi.fn()
    },
  )
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('合并校验扩展名、媒体类型、数目、大小与自定义错误，只接受有效项', () => {
  const reject = vi.fn()
  const accept = vi.fn()
  const tooLarge = new File(['123456'], 'large.PDF')
  const empty = new File([], '空.pdf')

  render(
    <Uploader
      accept='.PDF, image/*'
      maxSize={4}
      maxFiles={5}
      onFileValidate={(file) => (file.size ? null : '内容为空')}
      onFileReject={reject}
      onAccept={accept}
    />,
  )

  choose(pdf, photo, text, empty, tooLarge, new File(['ok'], 'extra.pdf'))
  expect(accept).toHaveBeenCalledExactlyOnceWith([pdf, photo])
  expect(reject).toHaveBeenCalledWith(text, 'File type not accepted')
  expect(reject).toHaveBeenCalledWith(empty, '内容为空')
  expect(reject).toHaveBeenCalledWith(tooLarge, 'File too large')

  expect(reject).toHaveBeenCalledWith(
    expect.any(File),
    'Maximum 5 files allowed',
  )

  expect(screen.getByRole('region')).toHaveAttribute('aria-invalid', 'true')
  act(() => vi.advanceTimersByTime(2000))
  expect(screen.getByRole('region')).toHaveAttribute('aria-invalid', 'false')
})

it('拖放、粘贴和键盘入口共享文件输入框，点击嵌套按钮只打开一次', () => {
  const accept = vi.fn()

  render(<Uploader onFileAccept={accept} />)

  const input = screen.getByLabelText('附件')
  const open = vi.spyOn(input, 'click').mockImplementation(() => {})
  const zone = screen.getByRole('region')

  fireEvent.click(screen.getByRole('button', { name: '选择文件' }))
  expect(open).toHaveBeenCalledOnce()
  fireEvent.click(zone)
  fireEvent.keyDown(zone, { key: 'Enter' })
  fireEvent.keyDown(zone, { key: ' ' })
  expect(open).toHaveBeenCalledTimes(4)

  Object.defineProperty(input, 'files', {
    writable: true,
    configurable: true,
    value: [],
  })

  vi.stubGlobal(
    'DataTransfer',
    class {
      files: File[] = []
      items = { add: (file: File) => this.files.push(file) }
    },
  )

  fireEvent.dragEnter(zone)
  expect(zone).toHaveAttribute('data-dragging')
  fireEvent.dragLeave(zone)
  expect(zone).not.toHaveAttribute('data-dragging')
  fireEvent.dragOver(zone)
  fireEvent.drop(zone, { dataTransfer: { files: [pdf] } })
  expect(zone).not.toHaveAttribute('data-dragging')

  fireEvent.paste(zone, {
    clipboardData: {
      items: [{ kind: 'string' }, { kind: 'file', getAsFile: () => text }],
    },
  })

  expect(accept.mock.calls).toEqual([[pdf], [text]])
  expect(screen.getAllByRole('listitem')).toHaveLength(2)
})

it('按文件展示上传进度、成功和错误，移除后忽略迟到回调', () => {
  let upload!: Parameters<NonNullable<FileUploadProps['onUpload']>>[1]
  const change = vi.fn()

  render(
    <Uploader
      onValueChange={change}
      onUpload={(_, callbacks) => {
        upload = callbacks
      }}
    />,
  )

  choose(pdf, photo, text)
  frame()
  act(() => upload.onProgress(pdf, 60))
  frame()

  expect(screen.getByRole('progressbar', { name: pdf.name })).toHaveAttribute(
    'aria-valuenow',
    '60',
  )

  expect(
    screen.getByRole('listitem', { name: pdf.name }),
  ).toHaveAccessibleDescription(/Uploading: 60%/)

  act(() => {
    upload.onSuccess(pdf)
    upload.onError(text, new Error('内容读取失败'))
  })

  expect(screen.queryByRole('progressbar', { name: pdf.name })).toBeNull()

  expect(
    screen.getByRole('listitem', { name: pdf.name }),
  ).toHaveAccessibleDescription(/Upload complete/)

  expect(screen.getByText('内容读取失败')).toBeInTheDocument()

  expect(screen.getByRole('img', { name: photo.name })).toHaveAttribute(
    'src',
    'blob:local',
  )

  expect(URL.createObjectURL).toHaveBeenCalledOnce()
  fireEvent.click(screen.getByRole('button', { name: '移除头像.png' }))
  act(() => upload.onSuccess(photo))
  expect(screen.queryByText(photo.name)).toBeNull()
  expect(change).toHaveBeenLastCalledWith([pdf, text])
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:local')
})

it('批量上传异常逐项反馈，清空同时释放预览并重置队列', () => {
  const change = vi.fn()

  render(
    <Uploader
      onValueChange={change}
      onUpload={() => {
        throw Error('上传异常')
      }}
    />,
  )

  choose(pdf, photo)
  frame()
  expect(screen.getAllByText('上传异常')).toHaveLength(2)
  fireEvent.click(screen.getByRole('button', { name: '全部清空' }))
  expect(screen.queryByRole('list')).toBeNull()
  expect(change).toHaveBeenLastCalledWith([])
  expect(URL.revokeObjectURL).toHaveBeenCalledOnce()
})

it('受控列表保留外部选择并同步替换，禁用时不可添加或清空', () => {
  const change = vi.fn()

  const { rerender, unmount } = render(
    <Uploader value={[pdf]} onValueChange={change} />,
  )

  choose(text)
  expect(change).toHaveBeenLastCalledWith([pdf, text])
  rerender(<Uploader value={[photo]} disabled onValueChange={change} />)
  choose(text)
  expect(screen.getByRole('listitem')).toHaveAccessibleName(photo.name)
  expect(screen.getByRole('button', { name: '全部清空' })).toBeDisabled()
  unmount()
  expect(URL.revokeObjectURL).toHaveBeenCalledOnce()
})

it.each([
  ['demo.mp4', 'video/mp4', FileVideoIcon],
  ['demo.mp3', 'audio/mpeg', FileAudioIcon],
  ['a.PDF', 'application/pdf', FileTextIcon],
  ['a.ts', '', FileCodeIcon],
  ['a.zip', 'application/zip', FileArchiveIcon],
  ['a.apk', '', FileCogIcon],
  ['unknown', '', FileIcon],
] as const)('为 %s 选择对应文件图标', (name, type, icon) => {
  expect(getFileIcon(new File([], name, { type })).type).toBe(icon)
})
