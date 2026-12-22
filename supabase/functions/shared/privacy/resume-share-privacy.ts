export interface SharePrivacyPolicy {
  purpose?: string | null
  show_phone?: boolean
  show_email?: boolean
  allow_comments?: boolean
}

export function needsPrivateCommentView(policy: SharePrivacyPolicy) {
  return (
    policy.purpose === 'showcase' ||
    policy.show_phone === false ||
    policy.show_email === false
  )
}

export function canReadShareComments(policy: SharePrivacyPolicy) {
  // 已有普通只读链接可以继续查看讨论。原本不公开评论的链接必须由本人主动开启。
  return policy.allow_comments === true || !needsPrivateCommentView(policy)
}

export function createContactRedactor(
  policy: SharePrivacyPolicy,
  basics: { phone?: unknown; email?: unknown } = {},
  replacement = '',
) {
  const secrets = [
    policy.show_phone === false ? basics.phone : null,
    policy.show_email === false ? basics.email : null,
  ].filter(
    (value): value is string =>
      typeof value === 'string' && value.trim().length > 0,
  )

  return (value: string) => {
    let text = value

    if (
      policy.show_email === false &&
      (text.includes('@') || text.includes('%40'))
    )
      text = text.replace(
        /(?:mailto:)?[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+(?:@|%40)[A-Z0-9.-]+\.[A-Z]{2,}/gi,
        replacement,
      )
    if (policy.show_phone === false)
      text = text.replace(
        /(?:tel:)?(?:\+?86[ -]?)?1[3-9]\d(?:[ -]?\d){8}\b/g,
        replacement,
      )

    for (const secret of secrets) {
      text = text.split(secret).join(replacement)
      text = text.split(encodeURIComponent(secret)).join(replacement)
    }

    return text
  }
}

const attachmentField =
  /^(?:(?:attachment|file)s?(?:_?(?:name|url|path|id|key|token|metadata))?|storage_?(?:key|path|url)|(?:download|signed)_?url)$/i

/** 公开快照保留已填联系方式的位置，不改变所有者的正文或历史版本。 */
export function redactShareContacts<T>(
  snapshot: T,
  policy: SharePrivacyPolicy,
): T {
  if (!needsPrivateCommentView(policy)) return snapshot

  const root = snapshot as Record<string, unknown> | null

  const redact = createContactRedactor(
    policy,
    (root?.basics as Record<string, unknown>) ?? {},
  )

  const visit = (value: unknown): unknown => {
    if (typeof value === 'string') {
      if (
        /\/storage\/v1\/object\/(?:sign|authenticated)\/|[?&](?:x-amz-signature|x-goog-signature)=/i.test(
          value,
        )
      )
        return ''

      return redact(value)
    }
    if (Array.isArray(value)) return value.map(visit)
    if (value && typeof value === 'object') {
      return Object.fromEntries(
        Object.entries(value)
          .filter(([key]) => !attachmentField.test(key))
          .map(([key, entry]) => [
            key,
            (policy.show_phone === false &&
              /^(phone|mobile|telephone|tel)$/i.test(key)) ||
            (policy.show_email === false && /^(email|mail)$/i.test(key))
              ? typeof entry === 'string' && entry.trim()
                ? 'XXXXXXX'
                : ''
              : visit(entry),
          ]),
      )
    }

    return value
  }

  return visit(snapshot) as T
}
