const LONG_EDGE = 1800
const MAX_URL_LENGTH = 480 * 1024

function canvasSize(width: number, height: number, longEdge = LONG_EDGE) {
  const scale = Math.min(1, longEdge / Math.max(width, height))

  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  }
}

export function encodeView(
  canvas: HTMLCanvasElement,
  transparent: boolean,
  signal?: AbortSignal,
) {
  let current = canvas

  for (;;) {
    signal?.throwIfAborted()

    let dataUrl = current.toDataURL('image/png')

    if (dataUrl.length <= MAX_URL_LENGTH) return dataUrl
    if (!transparent) {
      dataUrl = current.toDataURL('image/jpeg', 0.83)

      if (dataUrl.length <= MAX_URL_LENGTH) return dataUrl
    }

    const smaller = document.createElement('canvas')
    const ratio = Math.min(0.83, Math.sqrt(MAX_URL_LENGTH / dataUrl.length))

    smaller.width = Math.max(1, Math.floor(current.width * ratio))
    smaller.height = Math.max(1, Math.floor(current.height * ratio))

    smaller
      .getContext('2d')!
      .drawImage(current, 0, 0, smaller.width, smaller.height)

    current = smaller
  }
}

export async function readImageView(
  blob: Blob,
  transparent: boolean,
  signal?: AbortSignal,
) {
  const image = new Image()
  const url = URL.createObjectURL(blob)
  const abort = () => image.removeAttribute('src')

  try {
    signal?.throwIfAborted()
    signal?.addEventListener('abort', abort, { once: true })
    image.src = url

    await image.decode().catch(() => {
      signal?.throwIfAborted()

      throw new Error('图片无法解码，请检查原件能否正常打开。')
    })

    signal?.throwIfAborted()

    const canvas = document.createElement('canvas')
    const size = canvasSize(image.naturalWidth, image.naturalHeight)

    canvas.width = size.width
    canvas.height = size.height
    canvas.getContext('2d')!.drawImage(image, 0, 0, size.width, size.height)

    return encodeView(canvas, transparent, signal)
  } finally {
    signal?.removeEventListener('abort', abort)
    URL.revokeObjectURL(url)
  }
}
