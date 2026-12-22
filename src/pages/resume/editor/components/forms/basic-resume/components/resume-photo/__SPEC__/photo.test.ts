// @vitest-environment jsdom
import { File as NodeFile } from 'node:buffer'
import { afterEach, expect, test, vi } from 'vitest'
import { cropResumePhoto, readPhotoFile } from '../utils'

const jpeg = new Uint8Array([
  255, 216, 255, 192, 0, 8, 8, 1, 64, 2, 128, 1, 255, 218, 0, 2, 255, 217,
])

const picture = (data: Uint8Array) =>
  new NodeFile([data], 'sample.jpg') as unknown as File

const crop = { unit: '%' as const, x: 0, y: 0, width: 100, height: 100 }
const image = Object.assign(document.createElement('img'), {})

Object.defineProperties(image, {
  naturalWidth: { value: 1280 },
  naturalHeight: { value: 640 },
})

afterEach(() => {
  vi.unstubAllGlobals()
})

test('根据实际文件头和像素数校验，失败时释放位图', async () => {
  const close = vi.fn()

  const decode = vi
    .fn()
    .mockResolvedValueOnce({ width: 300, height: 400, close })
    .mockResolvedValueOnce({ width: 6000, height: 5000, close })

  vi.stubGlobal('createImageBitmap', decode)
  vi.stubGlobal('URL', { createObjectURL: () => 'blob:preview' })
  await expect(readPhotoFile(picture(new Uint8Array(4)))).rejects.toThrow(/JPG/)

  await expect(readPhotoFile(picture(new Uint8Array(8388609)))).rejects.toThrow(
    /8 MB/,
  )

  expect(decode).not.toHaveBeenCalled()
  expect(await readPhotoFile(picture(jpeg))).toBe('blob:preview')
  await expect(readPhotoFile(picture(jpeg))).rejects.toThrow(/尺寸/)
  expect(close).toHaveBeenCalledTimes(2)
})

test('按最长边缩放并降低编码质量直到满足照片大小和尺寸约束', async () => {
  const context = { fillRect: vi.fn(), drawImage: vi.fn() }

  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
    context as unknown as CanvasRenderingContext2D,
  )

  const encode = vi
    .spyOn(HTMLCanvasElement.prototype, 'toBlob')
    .mockImplementation((done, type, q) =>
      done(new Blob([q === 0.9 ? new Uint8Array(100000) : jpeg], { type })),
    )

  const result = await cropResumePhoto(image, crop)

  expect(result).toMatchObject({
    width: 640,
    height: 320,
    dataUrl: expect.stringMatching(/^data:image\/jpeg/),
  })

  expect(context.drawImage).toHaveBeenCalledWith(
    image,
    0,
    0,
    1280,
    640,
    0,
    0,
    640,
    320,
  )

  expect(encode.mock.calls.map((args) => args[2])).toEqual([0.9, 0.8])
})

test('超出裁切边界、无画布和编码失败分别返回可恢复错误', async () => {
  await expect(cropResumePhoto(image, { ...crop, x: 50 })).rejects.toThrow(
    /区域/,
  )

  vi.spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockReturnValueOnce(null)
    .mockReturnValue({
      fillRect: vi.fn(),
      drawImage: vi.fn(),
    } as unknown as CanvasRenderingContext2D)

  await expect(cropResumePhoto(image, crop)).rejects.toThrow(/浏览器/)

  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) =>
    done(null),
  )

  await expect(cropResumePhoto(image, crop)).rejects.toThrow(/更小/)
})
