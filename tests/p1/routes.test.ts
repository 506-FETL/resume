import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getExperienceTarget } from '../../src/routes/experience-target.ts'
import { describeRoute } from '../../src/routes/policy.ts'

test('直达页面与站内访问沿用一致的会话、分包和岗位门禁范围', () => {
  const early = ['/tracker', '/template', '/optimize', '/history']

  const sessions = [
    ...early,
    '/workspace',
    '/resume',
    '/assistant',
    '/experience',
    '/share',
  ]

  const gated = ['/resume', '/resume/editor', '/history', '/optimize', '/share']

  for (const path of [
    ...sessions,
    '/resume/editor',
    '/share/view/link',
    '/profile',
    '/assistant/detail',
  ]) {
    const route = describeRoute(path + '//', '?jobId=a', false)

    assert.equal(route.path, path)
    assert.equal(route.startSession, sessions.includes(path), path)
    assert.equal(route.earlyWorkspace, early.includes(path), path)
    assert.equal(route.jobGate, gated.includes(path), path)
    assert.equal(route.jobId, 'a')
    assert.equal(describeRoute(path, '', true).startSession, false)
  }
})

test('公开首页、旧邮件回调和分享预览保留独立入口', () => {
  assert.equal(describeRoute('/', '', false).isPublicHome, true)
  assert.equal(describeRoute('/', '?code=abc', true).isPublicHome, false)
  assert.equal(describeRoute('/share/view/id', '', false).isShareView, true)
  assert.equal(describeRoute('/share/view/id', '', false).prepareShare, false)
  assert.equal(describeRoute('/share', '', false).isShareView, false)
})

test('带岗位的简历库和分享管理等待归属检查，空参数保持原有处理', () => {
  for (const path of ['/resume', '/share']) {
    const prepare = path === '/resume' ? 'prepareLibrary' : 'prepareShare'

    assert.equal(describeRoute(path, '', false)[prepare], true)
    assert.equal(describeRoute(path, '?jobId=x', false)[prepare], false)
    assert.equal(describeRoute(path, '', true)[prepare], false)

    assert.equal(
      describeRoute(path, '?jobId=', false)[prepare],
      path === '/resume',
    )
  }
})

test('经历深链以 URL 中的目标为准，不混入上一次导航的版本和区块', () => {
  const state = { sourceId: 'old', versionId: 'v1', blockId: 'b1' }

  assert.deepEqual(getExperienceTarget('', state), state)

  assert.deepEqual(getExperienceTarget('?sourceId=new&blockId=b2', state), {
    sourceId: 'new',
    versionId: undefined,
    blockId: 'b2',
  })

  assert.equal(getExperienceTarget('?sourceId=', state), null)
  assert.equal(getExperienceTarget('', null), null)
})
