import { expect, test } from 'vitest'
import {
  canReadShareComments,
  redactShareContacts,
} from '../../../supabase/functions/shared/privacy/resume-share-privacy'
import { buildCommentAnchorDocument } from '../../../supabase/functions/shared/resume-comment-core'
import { createShareCommentView } from '../../../supabase/functions/resume-comments/access/private-view'

const basics = {
  name: '林晓',
  phone: '010-12345678',
  email: 'lin@example.test',
}

const file =
  'https://storage.example.test/storage/v1/object/sign/resume/cv.pdf?token=private'

const snapshot = {
  basics,
  work_experience: { items: [{ companyName: '公司 ' + basics.phone }] },
  attachments: [{ name: '原件', url: file }],
  fileUrl: file,
  title: basics.email + ' ' + basics.phone,
}

const { document, documentHash } = buildCommentAnchorDocument(
  snapshot,
  '2026-12-17',
)

const policy = { show_phone: false, show_email: false, allow_comments: true }
const view = createShareCommentView(policy, document)

function quote(field: string, length: number) {
  const node = document.nodes.find((n) => n.fieldKey === field)!

  return {
    nodeKey: node.nodeKey,
    nodeTextHash: node.nodeTextHash,
    createdAtContentHash: documentHash,
    exactQuote: node.text.slice(0, length),
    startGraphemeOffset: 0,
    endGraphemeOffset: length,
    blockOrdinal: 0,
    prefix: '旧上下文',
    suffix: '5678',
    attachments: [file],
  }
}

const comment = {
  id: 'c',
  author_user_id: 'u',
  body: [
    '这段建议精简',
    basics.phone,
    '138 1234 5678',
    basics.email,
    'LIN%40EXAMPLE.TEST',
    file,
  ].join(' '),
  attachments: [file],
  signedUrl: file,
}

const thread = {
  id: 't',
  anchor: quote('name', 2),
  anchor_status: 'anchored',
  comments: [comment],
  attachments: [file],
}

const hidden = { ...thread, id: 'private', anchor: quote('phone', 3) }

const event = {
  thread_id: 't',
  event_seq: 5,
  type: 'thread_created',
  sanitized_payload: { body: basics.email, attachment: file },
}

test('普通分享移除失联引用，保留公开联系方式、用户头像和评论里的普通链接', () => {
  const ordinary = createShareCommentView(
    { purpose: 'review', show_phone: true, show_email: true },
    document,
  )

  const url = 'https://example.org/demo'
  const profile = { id: 'u', full_name: '林晓', avatar_url: url }
  const resolver = { id: 'r', full_name: '苏宁', avatar_url: url }

  const visible = {
    ...thread,
    anchor: quote('email', 3),
    comments: [{ id: 'c', author_user_id: 'u', body: url }],
    resolved_at: '2026-12-18',
    resolved_by_kind: 'user',
    resolved_by_id: 'r',
  }

  const detached = {
    ...thread,
    id: 'old',
    anchor_status: 'detached',
    anchor: { ...thread.anchor, exactQuote: '旧原句' },
  }

  const result = ordinary.project({
    scope: { anchor_document: document },
    threads: [visible, detached],
    profiles: [profile, resolver],
    threadReadStates: [{ threadId: 't' }, { threadId: 'old' }],
    events: [{ ...event, type: 'anchor_detached', thread_id: 'old' }],
  })

  expect(result).toMatchObject({
    profiles: [profile, resolver],
    counts: { resolved: 1, unresolved: 0, detached: 0 },
    threads: [{ anchor: { exactQuote: 'lin' }, comments: [{ body: url }] }],
    threadReadStates: [{ threadId: 't' }],
    events: [{ type: 'thread_deleted', event_seq: 5 }],
  })

  expect(JSON.stringify(result)).not.toMatch(/旧原句|旧上下文|5678/)

  expect(
    ordinary.project({
      thread: detached,
      comment,
      event: { ...event, thread_id: 'old' },
    }),
  ).toMatchObject({
    thread: null,
    comment: null,
    event: { type: 'thread_deleted', event_seq: 5 },
  })
})

test('普通分享的已解决评论仍标记在原处时，只显示当前正文中存在的引用', () => {
  const ordinary = { purpose: 'review', show_phone: true, show_email: true }
  const resolved = { ...thread, resolved_at: '2026-12-18' }

  const { document: changed } = buildCommentAnchorDocument(
    { basics: { ...basics, name: '李明' } },
    '2026-12-17',
  )

  for (const current of [{ nodes: [] }, changed]) {
    const result = createShareCommentView(ordinary, current).project({
      threads: [resolved],
      thread: resolved,
    })

    expect(result).toMatchObject({ threads: [], thread: null })
    expect(JSON.stringify(result)).not.toContain(basics.name)
  }
})

test.each(['review', 'application', 'showcase', null])(
  '用途 %s 可独立授权评论，不自动公开此前受限的只读讨论',
  (purpose) => {
    for (const show_phone of [false, true])
      for (const show_email of [false, true]) {
        const current = { purpose, show_phone, show_email }

        expect(canReadShareComments({ ...current, allow_comments: true })).toBe(
          true,
        )

        expect(
          canReadShareComments({ ...current, allow_comments: false }),
        ).toBe(purpose !== 'showcase' && show_phone && show_email)
      }
  },
)

test('仅清洗关闭的联系方式，受限快照不含附件或签名地址，源数据不变', () => {
  for (const show_phone of [false, true])
    for (const show_email of [false, true]) {
      const current = { show_phone, show_email }
      const result = redactShareContacts(snapshot, current)

      expect(result.basics.phone).toBe(show_phone ? basics.phone : 'XXXXXXX')
      expect(result.basics.email).toBe(show_email ? basics.email : 'XXXXXXX')
      expect(result.title.includes(basics.phone)).toBe(show_phone)
      expect(result.title.includes(basics.email)).toBe(show_email)

      if (!show_phone || !show_email) {
        expect(result).not.toHaveProperty('attachments')
        expect(JSON.stringify(result)).not.toContain(file)
      }

      const partial = createShareCommentView(current, document)

      expect(Boolean(partial.publicAnchor(quote('phone', 3)))).toBe(show_phone)
      expect(Boolean(partial.publicAnchor(quote('email', 2)))).toBe(show_email)
    }

  expect(snapshot.attachments[0].url).toBe(file)

  expect(
    redactShareContacts({ basics: { phone: '', email: '' } }, policy).basics,
  ).toEqual({ phone: '', email: '' })
})

test('拒绝隐藏项、重复联系方式所在节点、错位选区和旧版本片段', () => {
  expect(view.publicAnchor(quote('phone', 3))).toBeNull()
  expect(view.publicAnchor(quote('email', 2))).toBeNull()
  expect(view.publicAnchor(quote('companyName', 2))).toBeNull()

  expect(
    view.publicAnchor({ ...quote('name', 2), exactQuote: '隐私' }),
  ).toBeNull()

  expect(
    view.publicAnchor({ ...quote('name', 2), nodeTextHash: 'b'.repeat(64) }),
  ).toBeNull()

  expect(view.publicAnchor(quote('name', 2))).toMatchObject({
    exactQuote: '林晓',
    prefix: '',
    suffix: '',
  })

  expect(() => createShareCommentView(policy, null)).toThrow()
})

test('首读、增量和写入回执都不返回隐藏引用、附件和原文，不改变原评论', () => {
  const scope = { anchor_document: document, attachmentUrl: file }

  const data = {
    scope,
    accessibleScopes: [scope],
    version: {
      version_name: basics.phone,
      milestone_name: basics.email,
      files: [file],
    },
    profiles: [
      { id: 'u', full_name: basics.email, avatar_url: file },
      { id: 'other', full_name: '旧作者' },
    ],
    threadReadStates: [
      { threadId: 't', attachment: file },
      { threadId: 'private' },
    ],
    threads: [
      thread,
      hidden,
      { ...thread, id: 'old', anchor_status: 'detached' },
    ],
    events: [event, { ...event, thread_id: 'private' }],
    hasMore: true,
    throughEventSeq: 7,
    attachments: [file],
  }

  const result = view.project(data)

  expect(result.threads).toHaveLength(1)
  expect(result.profiles).toHaveLength(1)

  expect(result).toMatchObject({
    threadReadStates: [{ threadId: 't' }],
    counts: { resolved: 0, unresolved: 1, detached: 0 },
    hasMore: true,
    throughEventSeq: 7,
    events: [{ type: 'thread_created' }, { type: 'thread_deleted' }],
  })

  for (const payload of [
    result,
    view.project({ thread, comment, event }),
    view.project({
      threads: [thread],
      profiles: data.profiles,
      events: [event],
    }),
  ]) {
    const encoded = JSON.stringify(payload)

    expect(encoded).toContain('这段建议精简')
    expect(encoded).toContain('林晓')

    expect(encoded).not.toMatch(
      /旧上下文|5678|example|原件|附件|storage|signedUrl|attachments|旧作者|sanitized_payload/i,
    )
  }

  expect(view.project({ thread: hidden, comment })).toMatchObject({
    thread: null,
    comment: null,
  })

  expect(
    view.project({
      anonymousId: 'a',
      scopeLastReadEventSeq: 4,
      attachments: [file],
    }),
  ).toEqual({ anonymousId: 'a', scopeLastReadEventSeq: 4 })

  expect(comment.body).toContain(basics.email)
  expect(thread.anchor.prefix).toBe('旧上下文')
})
