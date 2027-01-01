import { readFileRequest } from '../shared/http/file-request.ts'
import { corsPreflightResponse } from '../shared/http/cors.ts'
import { createRequestContext } from '../shared/http/request-context.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.103.0'
import {
  authenticateSupabaseUser,
  SupabaseAuthenticationError,
} from '../shared/auth/supabase-auth.ts'
import { EXPERIENCE_MAX_BYTES } from '../shared/experience-source-contract.ts'
import {
  parseExperienceInput,
  ExperienceRequestError,
} from './protocol/input.ts'
import { handleExperienceInput } from './application/operations.ts'

export async function handleExperienceRequest(request: Request) {
  if (request.method === 'OPTIONS') return corsPreflightResponse()

  const headers = createRequestContext(
    request,
    'experience-sources',
  ).responseHeaders()

  headers.set('Cache-Control', 'no-store')

  const respond = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: {
        ...Object.fromEntries(headers),
        'Content-Type': 'application/json',
      },
    })

  if (request.method !== 'POST')
    return respond({ code: 'invalid_request', error: '请求无效。' }, 400)

  try {
    const url = Deno.env.get('SUPABASE_URL') ?? ''

    const admin = createClient(
      url,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
      { auth: { persistSession: false, autoRefreshToken: false } },
    )

    const { userId } = await authenticateSupabaseUser({
      request,
      client: admin,
      supabaseUrl: url,
    })

    if (!userId)
      return respond({ code: 'unauthorized', error: '请先登录。' }, 401)

    if (
      Number(request.headers.get('content-length')) >
      EXPERIENCE_MAX_BYTES + 256 * 1024
    )
      return respond({ code: 'too_large', error: '文件或提取内容过大。' }, 413)

    const body = await readFileRequest(request).catch(() => null)

    if (!body)
      return respond({ code: 'invalid_request', error: '请求内容无效。' }, 400)

    const input = parseExperienceInput(body.input)
    const result = await handleExperienceInput(admin, userId, input, body.file)

    if (result instanceof Response) {
      for (const [key, value] of headers) result.headers.set(key, value)

      return result
    }

    return respond(result)
  } catch (error) {
    if (error instanceof SupabaseAuthenticationError)
      return respond(
        { code: 'unauthorized', error: '登录已失效，请重新登录。' },
        401,
      )
    if (error instanceof ExperienceRequestError)
      return respond({ code: error.code, error: error.message }, error.status)

    const code = (error as { message?: string })?.message

    const known: Record<string, [number, string]> = {
      source_changed: [409, '资料已变化，请刷新后重新选择要删除的资料。'],
      source_version_conflict: [409, '资料已变化，请核对最新内容后重新上传。'],
      operation_conflict: [409, '本次操作内容已改变，请重新发起保存。'],
      source_name_conflict: [409, '资料名称已更改，请刷新后重试。'],
      relation_limit: [409, '最多关联 200 份资料，请先移除部分关联。'],
      invalid_relation: [400, '资料关联请求无效，请重新读取后再操作。'],
      source_not_found: [404, '资料不存在或已删除。'],
      source_unavailable: [409, '资料暂时无法更新，请检查保存或删除状态。'],
      source_scope_mismatch: [409, '这份文件不能改存到其他位置，请重新上传。'],
      target_not_found: [404, '会话或简历不存在。'],
    }

    if (code && known[code])
      return respond({ code, error: known[code][1] }, known[code][0])

    return respond(
      { code: 'unavailable', error: '请求结果暂未确认，请稍后重试。' },
      503,
    )
  }
}
