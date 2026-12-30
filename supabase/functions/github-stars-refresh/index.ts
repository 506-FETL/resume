/* global Deno */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.103.0'
import { corsPreflightResponse } from '../shared/http/cors.ts'
import { hasValidMaintenanceToken } from '../shared/auth/maintenance-auth.ts'
import { createRequestContext } from '../shared/http/request-context.ts'
import {
  APP_GITHUB_REPOSITORY_KEY as repo,
  readGithubUpdate,
  type GithubRefreshErrorCode,
} from './core.ts'

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return corsPreflightResponse()

  const context = createRequestContext(request, 'github-stars-refresh')

  function fail(errorCode: string, status = 503) {
    context.log({
      level: status >= 500 ? 'error' : 'warn',
      event: 'request_failed',
      operation: 'refresh',
      status,
      errorCode,
    })

    return context.json({ error: errorCode }, status)
  }

  if (request.method !== 'POST') return fail('not_found', 404)

  const url = Deno.env.get('SUPABASE_URL')
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const token = Deno.env.get('BACKEND_MAINTENANCE_TOKEN')

  if (!url || !key || !token || token.length < 32)
    return fail('service_not_configured', 500)
  if (!hasValidMaintenanceToken(request, token))
    return fail('unauthorized', 401)

  // 定时任务固定刷新应用仓库，不接受外部仓库或参数。
  const body = (await request.text()).trim()

  if (body && !/^\{\s*\}$/.test(body)) return fail('unsupported_payload', 400)

  const admin = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const { data: current, error } = await admin
    .from('github_stars')
    .select('etag,consecutive_failures')
    .eq('repo', repo)
    .maybeSingle()

  if (error) return fail('github_cache_read_failed')

  async function upstreamFailure(code: GithubRefreshErrorCode, status = 503) {
    if (current) {
      const now = new Date().toISOString()

      const { error } = await admin
        .from('github_stars')
        .update({
          last_attempt_at: now,
          last_error_at: now,
          last_error_code: code,
          consecutive_failures: current.consecutive_failures + 1,
        })
        .eq('repo', repo)

      if (error) return fail('github_cache_write_failed')
    }

    return fail(code, status)
  }

  const headers = new Headers({
    Accept: 'application/vnd.github+json',
    'User-Agent': '506-resume-stars-refresh',
    'X-GitHub-Api-Version': '2022-11-28',
  })

  const githubToken = Deno.env.get('GITHUB_TOKEN')?.trim()

  if (current?.etag) headers.set('If-None-Match', current.etag)
  if (githubToken) headers.set('Authorization', `Bearer ${githubToken}`)

  let response: Response

  try {
    response = await fetch(`https://api.github.com/repos/${repo}`, {
      headers,
      signal: AbortSignal.timeout(5_000),
    })
  } catch (error) {
    return upstreamFailure(
      error instanceof DOMException && error.name === 'TimeoutError'
        ? 'github_timeout'
        : 'github_upstream_error',
    )
  }

  const result = await readGithubUpdate(response)

  if (result.error) return upstreamFailure(result.error, result.status)
  if (!current && result.status === 'not_modified')
    return fail('github_unexpected_status', 502)

  const now = new Date().toISOString()

  const refreshed = {
    fetched_at: now,
    last_attempt_at: now,
    consecutive_failures: 0,
    last_error_at: null,
    last_error_code: null,
  }

  const cache = admin.from('github_stars')

  const { error: writeError } =
    result.status === 'not_modified'
      ? await cache.update(refreshed).eq('repo', repo)
      : await cache.upsert(
          { repo, ...refreshed, stars: result.stars, etag: result.etag },
          { onConflict: 'repo' },
        )

  if (writeError) return fail('github_cache_write_failed')

  return context.json({ ok: true, status: result.status, stars: result.stars })
})
