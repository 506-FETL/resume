export async function thumbnail(file: File) {
  if (
    !['image/png', 'image/jpeg', 'image/webp'].includes(file.type) ||
    file.size > 5 * 1024 * 1024
  )
    throw new Error('请使用 5 MB 以内的 PNG、JPEG 或 WebP 图片')

  const image = await createImageBitmap(file).catch(() => null)

  if (!image) throw new Error('图片无法打开，请换一张')

  try {
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d')

    if (!context) throw new Error('当前浏览器无法处理图片')

    for (const size of [128, 96, 64, 48]) {
      canvas.width = canvas.height = size

      const scale = size / Math.max(image.width, image.height)
      const w = image.width * scale
      const h = image.height * scale

      context.drawImage(image, (size - w) / 2, (size - h) / 2, w, h)

      const data = canvas.toDataURL('image/webp', 0.88)

      if (data.length <= 16384) return data
    }

    throw new Error('缩略图过大，请换一张图片')
  } finally {
    image.close()
  }
}
