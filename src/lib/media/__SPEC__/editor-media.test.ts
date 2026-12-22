// @vitest-environment jsdom
import { it, expect, afterEach, vi } from 'vitest'
import { createCroppedImageFile } from '../crop-image'
import {
  inspectResumePhoto,
  resumePhotoSchema,
} from '../../../modules/resume/contracts/schema/form/identity/photo'
import {
  findDropContainer,
  findDropIndex,
  getEdgeScrollDelta,
  moveArrayItem,
} from '../../motion-behaviors/motion-drag'

afterEach(() => {
  vi.unstubAllGlobals()
})

const input = {
  imageSrc: 'photo',
  fileName: 'cv.photo.jpg',
  crop: { x: 10, y: 20, width: 50, height: 50 },
  outputSize: 320,
}

function setup() {
  vi.stubGlobal(
    'Image',
    class {
      naturalWidth = 1000
      naturalHeight = 800
      onload!: () => void
      onerror!: () => void
      set src(value: string) {
        if (value === 'bad') this.onerror()
        else this.onload()
      }
    },
  )

  const toBlob = vi.fn((done: BlobCallback, type: string) =>
    done(new Blob(['encoded'], { type })),
  )

  const ctx = {
    canvas: { toBlob },
    drawImage: vi.fn(),
    arc: vi.fn(),
    clip: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
  }

  const context = vi
    .spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockReturnValue(ctx as unknown as CanvasRenderingContext2D)

  return { ctx, toBlob, context }
}

it('圆形裁剪按百分比换算原图坐标，透明背景与实际编码保持一致', async () => {
  const { ctx, toBlob } = setup()

  const file = await createCroppedImageFile({
    ...input,
    shape: 'circle',
    mimeType: 'image/jpeg',
  })

  expect(file.name).toBe('cv.photo.png')
  expect(ctx.arc).toHaveBeenCalledWith(160, 160, 160, 0, Math.PI * 2)
  expect(ctx.clip).toHaveBeenCalledBefore(ctx.drawImage)

  expect(ctx.drawImage).toHaveBeenCalledWith(
    expect.anything(),
    100,
    160,
    500,
    400,
    0,
    0,
    320,
    320,
  )

  toBlob.mockImplementationOnce((done) =>
    done(new Blob(['png'], { type: 'image/png' })),
  )

  expect(
    (await createCroppedImageFile({ ...input, mimeType: 'image/webp' })).name,
  ).toBe('cv.photo.png')

  expect(toBlob).toHaveBeenLastCalledWith(
    expect.any(Function),
    'image/webp',
    0.85,
  )

  expect((await createCroppedImageFile(input)).type).toBe('image/jpeg')
})

it('图片损坏、画布不可用和编码失败分别返回错误', async () => {
  const { context, toBlob } = setup()

  await expect(
    createCroppedImageFile({ ...input, imageSrc: 'bad' }),
  ).rejects.toThrow('加载失败')

  context.mockReturnValueOnce(null)
  await expect(createCroppedImageFile(input)).rejects.toThrow('不支持')
  toBlob.mockImplementationOnce((done) => done(null))

  await expect(
    createCroppedImageFile({ ...input, mimeType: 'image/png' }),
  ).rejects.toThrow('裁剪失败')
})

it('照片尺寸读取跳过元数据，校验边长、声明、帧头与文件结束标记', () => {
  const url = (bytes: number[]) =>
    'data:image/jpeg;base64,' + btoa(String.fromCharCode(...bytes))

  const bytes = [
    255, 216, 255, 224, 0, 4, 0, 0, 255, 255, 192, 0, 8, 8, 0, 80, 0, 60, 1,
    255, 218, 0, 2, 255, 217,
  ]

  expect(inspectResumePhoto(url(bytes))).toEqual({ width: 60, height: 80 })

  expect(
    resumePhotoSchema.safeParse({ dataUrl: url(bytes), width: 80, height: 60 })
      .success,
  ).toBe(false)

  for (const [index, value] of [
    [0, 0],
    [2, 0],
    [5, 1],
    [10, 217],
    [12, 7],
    [14, 4],
    [17, 0],
    [20, 224],
    [24, 0],
  ]) {
    const altered = bytes.slice()

    altered[index] = value
    expect(inspectResumePhoto(url(altered))).toBeNull()
  }

  expect(inspectResumePhoto(url([1]))).toBeNull()
  expect(inspectResumePhoto('data:image/jpeg;base64,?')).toBeNull()
})

it('容器重叠选最小项，按视觉顺序定位，靠两端滚动且速度有上限', () => {
  const a = { id: 'outer', left: 0, top: 0, right: 200, bottom: 200 }
  const b = { id: 'inner', left: 20, top: 40, right: 80, bottom: 60 }
  const point = { x: 35, y: 40 }

  expect(findDropContainer(point, [a, b])).toBe('inner')
  expect(findDropContainer({ x: -1, y: 20 }, [a, b])).toBeNull()
  expect(findDropIndex(point, [b, { ...a, right: 30 }], 'x')).toBe(1)
  expect(findDropIndex(point, [a, b], 'y')).toBe(0)
  expect(findDropIndex({ x: 0, y: 300 }, [b, a], 'y')).toBe(2)
  expect(getEdgeScrollDelta({ x: 0, y: 300 }, a, 'y')).toBe(18)
  expect(getEdgeScrollDelta(point, b, 'y')).toBe(-18)
  expect(getEdgeScrollDelta({ x: 100, y: 99 }, a, 'x')).toBe(0)
  expect(moveArrayItem([1, 2, 3], 0, 9)).toEqual([2, 3, 1])
})
