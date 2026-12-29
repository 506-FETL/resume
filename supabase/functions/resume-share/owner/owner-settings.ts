import type { AdminClient, ShareJson } from '../types.ts'
import type { createRequestContext } from '../../shared/http/request-context.ts'
import type { readShareRequest } from '../transport/input.ts'
import { authenticateSupabaseUser } from '../../shared/auth/supabase-auth.ts'
import {
  verifyShareOwnership,
  consumeOwnerWriteLimit,
} from '../transport/repository.ts'
import { passwordError, passwordPatch } from './owner-password.ts'
import { scheduleBackground } from '../../shared/monitor/operation-metrics.ts'
import { notifyShareCommentSettings } from './notifications.ts'

export async function updateShareSettings({
  req,
  admin,
  supabaseUrl,
  serviceRoleKey,
  context,
  json,
  input,
}: {
  req: Request
  admin: AdminClient
  supabaseUrl: string
  serviceRoleKey: string
  context: ReturnType<typeof createRequestContext>
  json: ShareJson
  input: Awaited<ReturnType<typeof readShareRequest>>
}): Promise<Response> {
  const {
    shareId,
    label,
    password,
    expiresAt,
    settingsBody,
    passwordProvided,
    operation,
  } = input

  const { userId } = await authenticateSupabaseUser({
    request: req,
    client: admin,
    supabaseUrl,
  })

  if (!userId) return json({ error: 'unauthorized' }, 401)
  if (input.op === 'create_release') {
    const { ownerId, command } = settingsBody

    if (ownerId !== userId) return json({ error: 'account_changed' }, 403)

    const invalidPassword = passwordError(settingsBody.password, true)

    if (
      invalidPassword ||
      !command ||
      typeof command !== 'object' ||
      Array.isArray(command)
    )
      return json({ error: invalidPassword ?? 'invalid_command' }, 400)
    if (!(await consumeOwnerWriteLimit(admin, userId)))
      return json({ error: 'rate_limited' }, 429)

    const { password_hash } = await passwordPatch(password)

    const { data, error } = await admin.rpc('create_share_once', {
      p_owner_id: userId,
      p_command: command,
      p_password_hash: password_hash,
    })

    if (!error && data) return json(data)

    const code = typeof error?.code === 'string' ? error.code : ''

    if (['P0409', 'PS409', '23505'].includes(code))
      return json({ error: 'share_changed' }, 409)
    if (code === '42501' || code === 'P0002')
      return json({ error: 'not_found' }, 404)
    if (code.startsWith('22') || code.startsWith('23'))
      return json({ error: 'invalid_command' }, 400)

    context.log({
      level: 'error',
      event: 'database_write_failed',
      operation,
      status: 500,
      errorCode: 'database_unexpected',
      sqlState: code || undefined,
    })

    return json({ error: 'unexpected' }, 500)
  }
  if (!shareId) return json({ error: 'missing shareId' }, 400)

  const { expectedRevision, activationOperationId, activate } = settingsBody
  const activation = activate === true
  const passwordOnly = input.op === 'set_password'

  if (
    typeof expectedRevision !== 'number' ||
    !Number.isSafeInteger(expectedRevision) ||
    expectedRevision < 0
  )
    return json({ error: 'revision_required' }, 409)

  const invalidPassword = passwordError(
    settingsBody.password,
    passwordOnly || activation,
  )

  if (invalidPassword) return json({ error: invalidPassword }, 400)
  if (activation) {
    if (
      passwordOnly ||
      !password ||
      expectedRevision !== 0 ||
      typeof activationOperationId !== 'string' ||
      !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(
        activationOperationId,
      )
    )
      return json({ error: 'invalid_activation' }, 400)
  } else if (activate !== undefined || activationOperationId !== undefined)
    return json({ error: 'invalid_activation' }, 400)

  const patch: Record<string, unknown> = {}

  if (!passwordOnly && !activation) {
    if (Object.hasOwn(settingsBody, 'label')) {
      if (settingsBody.label !== null && typeof settingsBody.label !== 'string')
        return json({ error: 'invalid_label' }, 400)
      if (label && label.length > 120)
        return json({ error: 'label_too_long' }, 400)

      patch.label = label
    }
    if (Object.hasOwn(settingsBody, 'expiresAt')) {
      if (
        settingsBody.expiresAt !== null &&
        (!expiresAt || Number.isNaN(Date.parse(expiresAt)))
      )
        return json({ error: 'invalid_expiry' }, 400)

      patch.expires_at = expiresAt
    }

    for (const [key, column] of [
      ['showPhone', 'show_phone'],
      ['showEmail', 'show_email'],
      ['allowComments', 'allow_comments'],
    ] as const) {
      if (!Object.hasOwn(settingsBody, key)) continue
      if (typeof settingsBody[key] !== 'boolean')
        return json({ error: 'invalid_contact_policy' }, 400)

      patch[column] = settingsBody[key]
    }
  }

  if (!passwordProvided && !Object.keys(patch).length)
    return json({ error: 'missing_settings' }, 400)
  if (!(await verifyShareOwnership(admin, shareId, userId)))
    return json({ error: 'not_found' }, 404)
  if (!(await consumeOwnerWriteLimit(admin, userId)))
    return json({ error: 'rate_limited' }, 429)

  if (passwordProvided) {
    try {
      Object.assign(patch, await passwordPatch(password))
    } catch {
      context.log({
        level: 'error',
        event: 'password_hash_failed',
        operation,
        status: 500,
        errorCode: 'unexpected',
      })

      return json({ error: 'unexpected' }, 500)
    }
  }

  const { data: savedShare, error } = await admin.rpc('save_share_settings', {
    p_owner_id: userId,
    p_share_id: shareId,
    p_expected_revision: expectedRevision,
    p_patch: patch,
    p_activation_operation_id: activation ? activationOperationId : null,
  })

  if (error?.code === 'PS409')
    return json({ error: 'share_settings_conflict' }, 409)
  if (error?.code === 'PS401') return json({ error: 'password_required' }, 409)
  if (error) {
    context.log({
      level: 'error',
      event: 'database_write_failed',
      operation,
      status: 500,
      errorCode: 'database_unexpected',
      sqlState: error.code,
    })

    return json({ error: 'unexpected' }, 500)
  }
  if (!savedShare) return json({ error: 'not_found' }, 404)
  if (
    'allow_comments' in patch ||
    'show_phone' in patch ||
    'show_email' in patch
  ) {
    const realtimeSecret =
      Deno.env.get('RESUME_COMMENT_REALTIME_SECRET') ??
      Deno.env.get('RESUME_COMMENT_TOKEN_SECRET') ??
      serviceRoleKey

    scheduleBackground(
      notifyShareCommentSettings({
        admin,
        share: savedShare,
        userId,
        realtimeSecret,
      }).catch(() => {
        context.log({
          level: 'warn',
          event: 'comment_notification_failed',
          operation,
          status: 200,
          errorCode: 'database_unexpected',
        })
      }),
    )
  }

  return json({
    ok: true,
    settingsRevision: savedShare.settings_revision,
    settings: savedShare,
  })
}
