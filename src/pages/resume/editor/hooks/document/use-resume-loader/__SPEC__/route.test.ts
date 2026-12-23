// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react'
import { Suspense } from 'react'
import {
  generateAutomergeUrl,
  parseAutomergeUrl,
} from '@automerge/automerge-repo/slim'
import { expect, test } from 'vitest'
import { getCollaborationLoadKey, useCollaborationRoute } from '../route'

test('本人文档开启主持仅增加会话参数，保持同一文档加载身份', () => {
  const { result, rerender } = renderHook(useCollaborationRoute, {
    initialProps: new URLSearchParams('resumeId=r'),
  })

  expect(result.current).toEqual({ kind: 'none' })

  const key = getCollaborationLoadKey(result.current, 'r')

  rerender(new URLSearchParams('resumeId=r&collabSession=s'))

  expect(result.current).toEqual({
    kind: 'host-recovery',
    resumeId: 'r',
    sessionId: 's',
  })

  expect(getCollaborationLoadKey(result.current, 'r')).toBe(key)
})

test('同一邀请更换协作文档后生成不同加载身份，缺少会话或文档地址损坏时拒绝加载', async () => {
  const url = generateAutomergeUrl()
  const { documentId } = parseAutomergeUrl(url)

  const invitation = (docUrl: string) =>
    new URLSearchParams({ resumeId: 'r', collabSession: 's', docUrl })

  const { result, rerender } = renderHook(useCollaborationRoute, {
    initialProps: new URLSearchParams('resumeId=r'),
    wrapper: Suspense,
  })

  await act(async () => rerender(invitation(url)))
  await waitFor(() => expect(result.current.kind).toBe('invite'))

  expect(result.current).toEqual({
    kind: 'invite',
    resumeId: 'r',
    sessionId: 's',
    documentUrl: url,
    documentId,
  })

  const key = getCollaborationLoadKey(result.current, 'r')

  rerender(invitation(generateAutomergeUrl()))
  expect(result.current.kind).toBe('invite')
  expect(getCollaborationLoadKey(result.current, 'r')).not.toBe(key)

  rerender(invitation('automerge:broken'))
  expect(result.current).toEqual({ kind: 'invalid' })
  rerender(new URLSearchParams({ resumeId: 'r', docUrl: url }))
  expect(result.current).toEqual({ kind: 'invalid' })
})
