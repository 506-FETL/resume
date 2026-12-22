import { test, expect } from 'vitest'
import { definition } from '../../../../../tests/support/playwright/template'
import { buildResumeSnapshot } from '@/modules/resume/domain/history/build-snapshot'
import { applyShareResult, refreshDelay } from '../utils'

const initial = { phase: 'loading' } as const

const snapshot = buildResumeSnapshot({
  templateBinding: {
    source: 'official',
    templateId: 'default',
    templateVersion: 3,
  },
})

const content = {
  snapshot,
  templateDefinition: definition,
  contentRevision: 'one',
  sourceKind: 'current' as const,
}

const access = {
  shareId: 'link',
  releaseId: 'first',
  versionId: 1,
  allowComments: true,
  commentScopeId: 'scope',
  commentAccessToken: 'synthetic',
  commentAccessExpiresAt: '2027-01-01',
}

const ready = applyShareResult(initial, { ...content, ...access })

test('访问失效或需要密码时撤下旧正文和评论权限', () => {
  expect(
    applyShareResult(ready, { unavailable: true, needPassword: true }),
  ).toEqual({ phase: 'unavailable' })

  expect(applyShareResult(ready, { needPassword: true })).toEqual({
    phase: 'password',
    wrong: false,
    rateLimited: false,
  })

  expect(
    applyShareResult(ready, {
      needPassword: true,
      wrongPassword: true,
      rateLimited: true,
    }),
  ).toEqual({ phase: 'password', wrong: true, rateLimited: true })
})

test('重复版本复用正文，权限与发布信息每次独立更新', () => {
  expect(ready).toMatchObject({
    commentAccess: {
      scopeId: 'scope',
      privacyKey: 'link:legacy',
      context: { accessToken: 'synthetic', commentsEnabled: true },
    },
  })

  const next = applyShareResult(ready, {
    ...access,
    contentRevision: 'one',
    releaseId: 'second',
    commentPrivacy: 'new',
    allowComments: false,
    displayName: '修订版',
  })

  expect(next).toMatchObject({
    phase: 'ready',
    displayName: '修订版',
    commentAccess: {
      privacyKey: 'link:new',
      context: { releaseId: 'second', commentsEnabled: false },
    },
  })

  if (next.phase !== 'ready') throw new Error('缺少正文')

  expect(next.snapshot).toBe(snapshot)
  expect(next.templateDefinition).toBe(definition)

  expect(applyShareResult(next, { notModified: true })).toMatchObject({
    phase: 'ready',
    commentAccess: null,
    allowComments: false,
  })
})

test.each([
  'shareId',
  'releaseId',
  'versionId',
  'commentScopeId',
  'commentAccessToken',
  'commentAccessExpiresAt',
])('评论上下文缺少 %s 时不沿用上次凭据', (key) => {
  const result = applyShareResult(ready, {
    ...access,
    [key]: undefined,
    notModified: true,
  })

  expect(result).toMatchObject({ phase: 'ready', commentAccess: null })
})

test('首次响应或换版缺少正文时不能展示缓存中的其他版本', () => {
  expect(applyShareResult(initial, { notModified: true })).toEqual({
    phase: 'unavailable',
  })

  expect(applyShareResult(ready, { contentRevision: 'two', snapshot })).toEqual(
    { phase: 'unavailable' },
  )

  expect(
    applyShareResult(ready, {
      contentRevision: 'two',
      templateDefinition: definition,
    }),
  ).toEqual({ phase: 'unavailable' })
})

test('当前内容快速刷新，历史版本降低频率，连续出错后等待不超过一分钟', () => {
  expect(refreshDelay(ready, 0)).toBe(5000)
  expect(refreshDelay(ready, 2)).toBe(20000)
  expect(refreshDelay(ready, 10)).toBe(60000)

  const historical = applyShareResult(initial, {
    ...content,
    contentRevision: undefined,
  })

  expect(refreshDelay(historical, 0)).toBe(30000)
  expect(refreshDelay(historical, 2)).toBe(60000)
})
