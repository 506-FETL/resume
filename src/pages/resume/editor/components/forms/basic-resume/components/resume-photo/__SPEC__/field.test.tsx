// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useForm } from 'react-hook-form'
import { deferred } from '../../../../../../../../../../tests/support/vitest/deferred'
import type { BasicFormInput } from '@/modules/resume/contracts/schema/form/identity/basic'
import { ResumePhotoField } from '..'
import { cropResumePhoto, readPhotoFile } from '../utils'

vi.mock('../utils', () => ({
  readPhotoFile: vi.fn(),
  cropResumePhoto: vi.fn(),
}))

vi.mock('@/hooks/rendering/use-reduced-motion', () => ({
  useReducedMotion: () => true,
}))

const revoke = vi.fn()

function Form() {
  const form = useForm<BasicFormInput>()

  return <ResumePhotoField form={form} />
}

function choose() {
  const input = screen.getByLabelText('选择简历照片')
  const file = new File(['data'], 'photo.png', { type: 'image/png' })

  fireEvent.change(input, { target: { files: [file] } })
}

beforeEach(() => {
  vi.resetAllMocks()

  vi.stubGlobal(
    'URL',
    class extends URL {
      static revokeObjectURL = revoke
    },
  )

  vi.mocked(readPhotoFile).mockResolvedValue('blob:source')
})

afterEach(() => vi.unstubAllGlobals())

test('读取、解码、保存失败都允许恢复，移除照片后焦点回到选择按钮', async () => {
  vi.mocked(readPhotoFile).mockRejectedValueOnce(Error('文件太大'))

  const dataUrl = 'data:image/png;base64,AAAA'

  vi.mocked(cropResumePhoto)
    .mockRejectedValueOnce(Error('处理失败'))
    .mockResolvedValueOnce({ dataUrl, width: 300, height: 400 })

  const { unmount } = render(<Form />)
  const click = vi.spyOn(screen.getByLabelText('选择简历照片'), 'click')

  fireEvent.click(screen.getByRole('button', { name: '添加照片' }))
  expect(click).toHaveBeenCalledOnce()
  choose()
  expect(await screen.findByRole('alert')).toHaveTextContent('文件太大')
  choose()

  const image = (await screen.findByAltText('待裁切照片')) as HTMLImageElement

  expect(screen.getByRole('button', { name: '使用照片' })).toBeDisabled()
  fireEvent.error(image)
  expect(screen.getByRole('alert')).toHaveTextContent('照片无法解码')
  image.width = 600
  image.height = 800
  fireEvent.load(image)
  fireEvent.click(screen.getByRole('button', { name: '使用照片' }))

  await waitFor(() =>
    expect(screen.getByRole('alert')).toHaveTextContent('处理失败'),
  )

  fireEvent.click(screen.getByRole('button', { name: '使用照片' }))
  expect(await screen.findByAltText('简历照片')).toHaveAttribute('src', dataUrl)

  expect(cropResumePhoto).toHaveBeenCalledWith(
    image,
    expect.objectContaining({ unit: '%', width: 80 }),
  )

  fireEvent.click(await screen.findByRole('button', { name: '移除' }))
  expect(screen.getByRole('button', { name: '添加照片' })).toHaveFocus()
  unmount()
  expect(revoke).toHaveBeenCalledWith('blob:source')
})

test('取消裁切不改表单，卸载后才完成读取也会释放临时地址', async () => {
  const { unmount } = render(<Form />)

  choose()
  fireEvent.click(await screen.findByRole('button', { name: '取消' }))
  expect(await screen.findByRole('button', { name: '添加照片' })).toBeEnabled()
  expect(cropResumePhoto).not.toHaveBeenCalled()

  const later = deferred<string>()

  vi.mocked(readPhotoFile).mockReturnValueOnce(later.promise)
  choose()
  unmount()

  await act(async () => {
    later.resolve('blob:late')
  })

  expect(revoke.mock.calls).toEqual([['blob:source'], ['blob:late']])
})

test('裁切过程中点取消，不把稍后生成的照片写回表单', async () => {
  const crop = deferred<Awaited<ReturnType<typeof cropResumePhoto>>>()

  vi.mocked(cropResumePhoto).mockReturnValueOnce(crop.promise)

  const { unmount } = render(<Form />)

  choose()

  const image = await screen.findByAltText('待裁切照片')

  fireEvent.load(image, { target: { width: 600, height: 800 } })
  fireEvent.click(screen.getByRole('button', { name: '使用照片' }))
  expect(cropResumePhoto).toHaveBeenCalledOnce()
  fireEvent.click(screen.getByRole('button', { name: '取消' }))

  await act(async () =>
    crop.resolve({
      dataUrl: 'data:image/png;base64,AAAA',
      width: 300,
      height: 400,
    }),
  )

  expect(screen.queryByAltText('简历照片')).toBeNull()
  unmount()
})
