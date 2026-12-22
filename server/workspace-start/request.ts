import { fail } from './response.js'

export interface Config {
  VITE_SUPABASE_URL?: string
  VITE_SUPABASE_PUBLISHABLE_KEY?: string
}

export const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i

export async function readStartRequest(request: Request, config: Config) {
  const headers = request.headers
  const preview = headers.get('x-workspace-preview') === '1'
  const site = headers.get('sec-fetch-site')

  if (request.method !== 'POST') return fail(405)
  if (
    (site && site !== 'same-origin') ||
    headers.get('x-workspace-start') !== '1' ||
    headers.get('content-type')?.split(';')[0] !== 'application/json'
  )
    return fail(403)
  if (Number(headers.get('content-length')) > 4096) return fail(413)

  const key = config.VITE_SUPABASE_PUBLISHABLE_KEY
  const origin = config.VITE_SUPABASE_URL

  if (!key?.startsWith('sb_publishable_') || !origin?.startsWith('https://'))
    return fail(503)

  const base = new URL(origin)
  const raw = await request.text()

  if (raw.length > 4096) return fail(413)

  let body

  try {
    body = JSON.parse(raw)
  } catch {
    return fail(400)
  }

  if (!body || Object.keys(body).length !== 1) return fail(400)

  const bearer = headers.get('authorization')

  if (typeof body.owner === 'string' && uuid.test(body.owner)) {
    if (!bearer || !/^Bearer [^\s,]+$/.test(bearer)) return fail(401)

    return {
      kind: 'cards',
      owner: body.owner as string,
      bearer,
      base,
      key,
      preview,
    } as const
  }
  if (bearer || typeof body.refresh_token !== 'string' || !body.refresh_token)
    return fail(400)

  return {
    kind: 'renew',
    refreshToken: body.refresh_token as string,
    base,
    key,
    preview,
  } as const
}
