import { officeExtension } from '../../src/lib/experience-sources/file-view/office-format.mjs'
import { FileViewError } from './errors.mjs'
import { renderOfficeView } from './render.mjs'

const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i

const errorMessages = {
  'invalid-document': '文件或页码无法读取，请检查原件和选定的页码。',
  'unsupported-format': '暂不支持查看这种文件的页面。',
  unavailable: '页面渲染服务暂时不可用，请稍后重试。',
  timeout: '生成页面画面超时，请重试。',
  'input-too-large': '这份原件超过了渲染服务能处理的大小。',
  'output-too-large': '这一页的画面过大，暂时无法生成。',
}

async function readInput(request) {
  let raw = request.body

  if (raw === undefined) {
    const chunks = []
    let length = 0

    for await (const chunk of request) {
      const bytes = Buffer.from(chunk)

      length += bytes.byteLength

      if (length > 4096) return null

      chunks.push(bytes)
    }

    raw = Buffer.concat(chunks)
  }
  if (Buffer.isBuffer(raw)) raw = raw.toString()
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw)
    } catch {
      return null
    }
  }
  if (
    !raw ||
    typeof raw.sourceId !== 'string' ||
    typeof raw.versionId !== 'string' ||
    !uuid.test(raw.sourceId) ||
    !uuid.test(raw.versionId)
  )
    return null
  if (
    raw.page !== undefined &&
    (!Number.isSafeInteger(raw.page) || raw.page < 1)
  )
    return null
  if (
    raw.sheet !== undefined &&
    (typeof raw.sheet !== 'string' ||
      !raw.sheet.trim() ||
      raw.sheet.length > 100)
  )
    return null

  return {
    sourceId: raw.sourceId,
    versionId: raw.versionId,
    page: raw.page,
    sheet: raw.sheet,
  }
}

export async function handleExperienceFileView(request, response, env) {
  response.setHeader('Cache-Control', 'private, no-store')

  const controller = new AbortController()

  function abort() {
    controller.abort()
  }

  function fail(status, message) {
    response.statusCode = status
    response.setHeader('Content-Type', 'application/json; charset=utf-8')
    response.end(JSON.stringify({ error: message }))
  }

  response.once('close', abort)

  try {
    if (request.method !== 'POST') return fail(405, '请使用 POST 查看资料。')

    const token = request.headers.authorization

    if (typeof token !== 'string' || !token.startsWith('Bearer '))
      return fail(401, '请先登录后查看资料。')

    const target = await readInput(request)

    if (!target) return fail(400, '资料、版本或页码无效。')

    const base = env.VITE_SUPABASE_URL
    const key = env.VITE_SUPABASE_PUBLISHABLE_KEY

    if (!base || !key) return fail(503, '资料服务尚未配置。')

    const url = new URL('/functions/v1/experience-sources', base)

    const region =
      env.VITE_EXPERIENCE_SOURCES_FUNCTION_REGION ??
      env.VITE_SUPABASE_FUNCTION_REGION ??
      'us-east-1'

    if (region !== 'auto') url.searchParams.set('forceFunctionRegion', region)

    const form = new FormData()

    form.set(
      'input',
      JSON.stringify({
        action: 'download',
        sourceId: target.sourceId,
        versionId: target.versionId,
      }),
    )

    const source = await fetch(url, {
      method: 'POST',
      redirect: 'error',
      headers: { Authorization: token, apikey: key },
      body: form,
      signal: controller.signal,
    })

    if (!source.ok) {
      const detail = await source.json().catch(() => null)

      return fail(
        source.status,
        typeof detail?.error === 'string'
          ? detail.error
          : '无法读取这个版本的原件。',
      )
    }

    const disposition = source.headers.get('content-disposition') ?? ''
    const encodedName = /filename\*=UTF-8''([^;]+)/i.exec(disposition)?.[1]

    const extension = officeExtension(
      decodeURIComponent(encodedName ?? ''),
      source.headers.get('content-type'),
    )

    if (!extension) return fail(400, '这份资料没有可查看的 Office 页面。')

    const { image, label, pageCount } = await renderOfficeView(
      new Uint8Array(await source.arrayBuffer()),
      extension,
      target,
      controller.signal,
    )

    controller.signal.throwIfAborted()
    response.setHeader('Content-Type', 'image/png')
    response.setHeader('X-File-View-Page-Count', String(pageCount))
    response.setHeader('X-File-View-Label', encodeURIComponent(label))
    response.end(image)
  } catch (error) {
    if (controller.signal.aborted || response.writableEnded) return

    const message =
      errorMessages[error.code] ??
      (error instanceof FileViewError
        ? error.message
        : '页面画面生成失败，请核对文件、工作表和页码后重试。')

    fail(
      error.code === 'timeout' ? 504 : error.code === 'unavailable' ? 503 : 422,
      message,
    )
  } finally {
    response.off('close', abort)
  }
}
