import type { ImportMapping } from '../shared/resume-import-contract.ts'
import {
  ImportError,
  readBoundedJson,
  type ImportErrorCode,
} from '../shared/http/bounded-json.ts'
import { buildCorsHeaders, corsPreflightResponse } from '../shared/http/cors.ts'
import {
  IMPORT_MAPPING_VERSION,
  MAX_IMPORT_AI_CHARACTERS,
  MAX_IMPORT_AI_LINES,
  normalizeImportLines,
} from '../shared/resume-import-contract.ts'
import {
  hashImportLines,
  IMPORT_REQUEST_TIMEOUT_MS,
  requestImportMapping,
} from './core.ts'

import type { ModelProfile } from '../shared/model-profile.ts'
import { ConnectionError } from '../shared/ai-connection.ts'

export type ImportReservation =
  | { state: 'cached'; mapping: unknown }
  | { state: 'reserved' }
  | { state: 'rate_limited' }

export interface ImportDependencies {
  connection: (
    userId: string,
  ) => Promise<{ apiKey: string; profile?: ModelProfile; personal: boolean }>
  authenticate: (
    request: Request,
    signal: AbortSignal,
  ) => Promise<string | null>
  reserve: (params: {
    userId: string
    contentHash: string
    signal: AbortSignal
  }) => Promise<ImportReservation>
  cache: (params: {
    userId: string
    contentHash: string
    mapping: ImportMapping
    signal: AbortSignal
  }) => Promise<void>
  fetcher: typeof fetch
  timeoutMs?: number
  upstreamTimeoutMs?: number
}

const ERROR_STATUS: Record<ImportErrorCode, number> = {
  unauthorized: 401,
  too_large: 413,
  rate_limited: 429,
  unavailable: 503,
  invalid_request: 400,
}

export async function handleImportRequest(
  request: Request,
  dependencies: ImportDependencies,
): Promise<Response> {
  if (request.method === 'OPTIONS') return corsPreflightResponse()

  const headers = buildCorsHeaders()

  headers.set('Content-Type', 'application/json; charset=utf-8')
  headers.set('Cache-Control', 'no-store')

  const respond = (body: unknown, status: number) =>
    new Response(JSON.stringify(body), { status, headers })

  const fail = (code: ImportErrorCode) =>
    respond({ error: code }, ERROR_STATUS[code])

  if (request.method !== 'POST') return fail('invalid_request')

  const signal = AbortSignal.any([
    request.signal,
    AbortSignal.timeout(dependencies.timeoutMs ?? IMPORT_REQUEST_TIMEOUT_MS),
  ])

  try {
    signal.throwIfAborted()

    const userId = await dependencies.authenticate(request, signal)

    if (!userId) return fail('unauthorized')

    const declaredSize = Number(request.headers.get('Content-Length'))

    if (declaredSize > 256_000) return fail('too_large')

    const body = await readBoundedJson(request.body, 256_000, signal)

    if (
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body) ||
      Object.keys(body).length !== 1 ||
      !('text' in body) ||
      typeof body.text !== 'string'
    )
      return fail('invalid_request')

    const lines = normalizeImportLines(body.text)

    if (!lines.length) return fail('invalid_request')
    if (
      lines.length > MAX_IMPORT_AI_LINES ||
      lines.join('\n').length > MAX_IMPORT_AI_CHARACTERS
    )
      return fail('too_large')

    const { apiKey, profile, personal } = await dependencies.connection(userId)
    const contentHash = await hashImportLines(lines)

    if (!personal) {
      const reservation = await dependencies.reserve({
        userId,
        contentHash,
        signal,
      })

      if (reservation.state === 'cached') {
        return respond(
          {
            version: IMPORT_MAPPING_VERSION,
            mapping: reservation.mapping,
            cached: true,
          },
          200,
        )
      }
      if (reservation.state !== 'reserved') return fail(reservation.state)
    }

    const mapping = await requestImportMapping({
      lines,
      apiKey,
      profile,
      signal,
      fetcher: dependencies.fetcher,
      timeoutMs: dependencies.upstreamTimeoutMs,
    })

    if (!personal)
      await dependencies
        .cache({ userId, contentHash, mapping, signal })
        .catch(() => console.warn('简历识别结果未缓存'))

    return respond(
      { version: IMPORT_MAPPING_VERSION, mapping, cached: false },
      200,
    )
  } catch (error) {
    if (error instanceof ConnectionError)
      return respond(
        { error: 'connection_error', message: error.message },
        error.status,
      )

    return fail(error instanceof ImportError ? error.code : 'unavailable')
  }
}
