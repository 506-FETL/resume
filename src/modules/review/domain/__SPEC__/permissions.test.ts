import { expect, test } from 'vitest'
import type { CommentAuthor } from '../../contracts/threads'
import { canManageComment, resolveCommentPermissions } from '../permissions'

const author: CommentAuthor = {
  kind: 'user',
  userId: 'member',
  displayName: '作者',
  avatarUrl: null,
}

const anonymous: CommentAuthor = {
  kind: 'anonymous',
  anonymousId: 'visitor',
  displayName: '匿名用户',
  avatarSeed: 'visitor',
}

const member = {
  kind: 'collaborator',
  userId: 'member',
  sessionId: 'session',
  resumeId: 'resume',
  versionId: 5,
  memberLeaseId: 'member-lease',
  scopeId: 'scope',
} as const

const share = {
  kind: 'share',
  shareId: 'share',
  privacyKey: 'share:true:true',
  releaseId: 'release',
  versionId: 5,
  accessToken: 'token',
  anonymous: { id: 'visitor', secret: 'key' },
} as const

test('所有者能管理全部评论，失效后收回所有写权限', () => {
  const access = { kind: 'owner', resumeId: 'resume' } as const
  const owner = resolveCommentPermissions(access, 'owner', true)
  const unavailable = resolveCommentPermissions(access, 'owner', false)

  expect(canManageComment(anonymous, owner)).toBe(true)
  expect(canManageComment(author, owner)).toBe(true)
  expect(unavailable).toMatchObject({ canCreate: false, canModerateAll: false })
  expect(canManageComment(author, unavailable)).toBe(false)
})

test('编辑者只能处理自己的内容，降为只读后也不能再改自己的评论', () => {
  const editor = resolveCommentPermissions(
    { ...member, role: 'editor' },
    'member',
    true,
  )

  const viewer = resolveCommentPermissions(
    { ...member, role: 'viewer' },
    'member',
    true,
  )

  expect(canManageComment(author, editor)).toBe(true)
  expect(canManageComment(anonymous, editor)).toBe(false)
  expect(canManageComment(author, viewer)).toBe(false)
  expect(viewer.canCreate).toBe(false)
})

test('分享访客登录后只能管理账号评论，关闭评论后两种身份都不能写', () => {
  const writer = resolveCommentPermissions(
    { ...share, commentsEnabled: true },
    'member',
    true,
  )

  const reader = resolveCommentPermissions(
    { ...share, commentsEnabled: false },
    'member',
    true,
  )

  expect(canManageComment(author, writer)).toBe(true)
  expect(canManageComment(anonymous, writer)).toBe(false)

  const guest = resolveCommentPermissions(
    { ...share, commentsEnabled: true },
    null,
    true,
  )

  expect(canManageComment(anonymous, guest)).toBe(true)
  expect(canManageComment(author, guest)).toBe(false)

  expect(canManageComment({ ...anonymous, anonymousId: 'other' }, writer)).toBe(
    false,
  )

  expect(canManageComment(author, reader)).toBe(false)
  expect(canManageComment(anonymous, reader)).toBe(false)
})
