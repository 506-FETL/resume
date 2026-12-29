// @vitest-environment jsdom
import { beforeEach, afterEach, expect, test, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { toast } from 'sonner'
import { ProfileAvatar } from '..'
import { MAX_AVATAR_SIZE } from '../../../const'
import { changeAvatar } from '@/modules/identity/adapters/profile-service'
import { createCroppedImageFile } from '@/lib/media/crop-image'

vi.mock('@/modules/identity/flows/components/current-user-avatar', () => ({
  CurrentUserAvatar: () => null,
}))

vi.mock('@/modules/identity/adapters/profile-service', () => ({
  beginProfileEdit: (field: string) => ({
    field,
    owner: 'owner',
    accountRevision: 1,
    expected:
      field === 'email'
        ? 'old@example.org'
        : field === 'full_name'
          ? '原名'
          : null,
  }),
  isCurrentProfileEdit: () => true,
  changeAvatar: vi.fn(),
}))

vi.mock('@/lib/media/crop-image', () => ({ createCroppedImageFile: vi.fn() }))
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))

const image = new File(['img'], 'portrait.png', { type: 'image/png' })
const create = vi.fn()
const release = vi.fn()
const button = (name: string) => screen.getByRole('button', { name })

function mount() {
  const { container, unmount } = render(<ProfileAvatar />)
  const input = container.querySelector('input')!

  const choose = (...files: File[]) =>
    fireEvent.change(input, { target: { files } })

  return { input, choose, unmount }
}

beforeEach(() => {
  vi.resetAllMocks()
  create.mockReturnValue('blob:portrait')

  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = create
      static revokeObjectURL = release
    },
  )
})

afterEach(() => vi.unstubAllGlobals())

test('取消选图、非图片、超过五兆都不创建裁剪地址', () => {
  const { input, choose } = mount()
  const open = vi.spyOn(input, 'click')

  fireEvent.click(button('更换头像'))
  expect(open).toHaveBeenCalledOnce()
  choose()
  expect(toast.error).not.toHaveBeenCalled()
  choose(new File(['text'], 'notes.txt', { type: 'text/plain' }))
  expect(toast.error).toHaveBeenCalledWith('请选择图片文件')

  const big = new File([], 'big.png', { type: 'image/png' })

  Object.defineProperty(big, 'size', { value: MAX_AVATAR_SIZE + 1 })
  choose(big)
  expect(toast.error).toHaveBeenCalledWith('图片大小不能超过 5MB')
  expect(create).not.toHaveBeenCalled()
  expect(screen.queryByRole('dialog')).toBeNull()
})

test('裁剪完成才可提交，上传失败保留所选形状，重试上传裁剪后的头像', async () => {
  const { choose, unmount } = mount()
  const avatar = new File(['cropped'], 'portrait.webp', { type: 'image/webp' })

  vi.mocked(createCroppedImageFile).mockResolvedValue(avatar)
  vi.mocked(changeAvatar).mockRejectedValueOnce(Error('离线'))
  choose(image)

  const img = await screen.findByAltText('待裁剪头像')

  expect(button('保存头像')).toBeDisabled()

  Object.defineProperties(img, {
    naturalWidth: { value: 900 },
    naturalHeight: { value: 600 },
  })

  fireEvent.load(img)
  fireEvent.click(button('方形'))
  fireEvent.click(button('保存头像'))

  await waitFor(() =>
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('离线')),
  )

  expect(createCroppedImageFile).toHaveBeenCalledWith(
    expect.objectContaining({
      shape: 'square',
      imageSrc: 'blob:portrait',
      fileName: image.name,
      mimeType: 'image/webp',
      outputSize: 192,
    }),
  )

  fireEvent.click(button('圆形'))
  fireEvent.click(button('保存头像'))

  await waitFor(() =>
    expect(toast.success).toHaveBeenCalledWith('头像更新成功'),
  )

  expect(createCroppedImageFile).toHaveBeenLastCalledWith(
    expect.objectContaining({ shape: 'circle' }),
  )

  expect(changeAvatar).toHaveBeenLastCalledWith(avatar, {
    field: 'avatar_url',
    owner: 'owner',
    accountRevision: 1,
    expected: null,
  })

  unmount()
  expect(release).toHaveBeenCalledWith('blob:portrait')
})

test('取消后重新选图会释放上一张，未保存不上传', async () => {
  const { choose } = mount()

  create.mockReturnValueOnce('blob:first')
  choose(image)
  fireEvent.click(await screen.findByRole('button', { name: '取消' }))
  await screen.findByRole('button', { name: '更换头像' })
  choose(image)
  expect(release).toHaveBeenCalledWith('blob:first')

  expect(await screen.findByAltText('待裁剪头像')).toHaveAttribute(
    'src',
    'blob:portrait',
  )

  expect(changeAvatar).not.toHaveBeenCalled()
})
