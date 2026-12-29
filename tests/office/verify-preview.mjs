import { text } from 'node:stream/consumers'
import { officeFixtures } from './fixtures.mjs'

const png = Buffer.from('89504e470d0a1a0a', 'hex')

export async function verifyPreview(origin, token, fixtures, bypass) {
  const base = new URL(origin)

  if (
    base.origin !== origin ||
    !(
      (base.protocol === 'http:' && base.hostname === '127.0.0.1') ||
      (base.protocol === 'https:' &&
        /^[a-z0-9-]+\.vercel\.app$/.test(base.host))
    )
  )
    throw new Error('只允许本机回环地址或隔离的 Vercel 预览地址。')

  if (!/^[a-zA-Z0-9_-]{24,128}$/.test(token))
    throw new Error('需要隔离下载服务的一次性随机值。')

  async function request(target, bearer, status) {
    const headers = new Headers({ 'Content-Type': 'application/json' })

    if (bearer) headers.set('Authorization', 'Bearer ' + bearer)
    if (bypass) headers.set('x-vercel-protection-bypass', bypass)

    const response = await fetch(new URL('/api/experience-file-view', base), {
      method: 'POST',
      redirect: 'error',
      headers,
      body: JSON.stringify(target),
      signal: AbortSignal.timeout(300_000),
    })

    if (response.status !== status)
      throw new Error(`预览返回 HTTP ${response.status}，预期 ${status}。`)

    if (status !== 200) await response.body?.cancel()

    return response
  }

  await request(fixtures[0].target, null, 401)
  await request(fixtures[0].target, 'invalid-test-token', 403)

  for (const { target, label } of fixtures) {
    const response = await request(target, token, 200)
    const image = Buffer.from(await response.arrayBuffer())

    if (
      response.headers.get('content-type') !== 'image/png' ||
      response.headers.get('cache-control') !== 'private, no-store' ||
      response.headers.get('x-file-view-page-count') !== '1' ||
      response.headers.get('x-file-view-label') !== encodeURIComponent(label) ||
      image.length <= 1024 ||
      !image.subarray(0, png.length).equals(png)
    )
      throw new Error('页面图片、页码或缓存策略与测试文档不符。')
  }
}

if (import.meta.main) {
  // 只接受临时下载服务生成的随机值。凭据不进入参数、URL 或错误日志。
  try {
    await verifyPreview(
      process.env.OFFICE_PREVIEW_ORIGIN,
      (await text(process.stdin)).trim(),
      await officeFixtures(),
      process.env.VERCEL_AUTOMATION_BYPASS_SECRET,
    )

    process.stdout.write(
      '匿名与无权请求均被拒绝，DOCX 和指定的 XLSX 工作表预览通过。\n',
    )
  } catch {
    console.error('隔离环境的 Office 预览验证失败。')
    process.exitCode = 1
  }
}
