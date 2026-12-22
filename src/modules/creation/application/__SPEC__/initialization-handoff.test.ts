import { afterEach, expect, test } from 'vitest'
import {
  changeCreationAccount,
  getCreationAccountVersion,
  rememberCreatedResumeInitialization,
  takeCreatedResumeInitialization,
} from '../initialization-handoff'

const draft = {
  ownerId: 'alice',
  resumeId: 'new',
  updatedAt: 'now',
  snapshot: {},
}

afterEach(() => changeCreationAccount(undefined))

test('同一账户刷新仍能交接一次新稿，重新打开时必须重新读取', () => {
  changeCreationAccount('alice')

  const version = getCreationAccountVersion()

  changeCreationAccount('alice')
  rememberCreatedResumeInitialization(draft, version)
  expect(takeCreatedResumeInitialization('new', 'alice')).toEqual(draft)
  expect(takeCreatedResumeInitialization('new', 'alice')).toBeUndefined()
})

test('切换账户再返回时清除交接结果，拒绝旧请求的迟到响应', () => {
  changeCreationAccount('alice')

  const version = getCreationAccountVersion()

  rememberCreatedResumeInitialization(draft, version)
  changeCreationAccount('bob')
  changeCreationAccount('alice')
  expect(takeCreatedResumeInitialization('new', 'alice')).toBeUndefined()
  rememberCreatedResumeInitialization(draft, version)
  expect(takeCreatedResumeInitialization('new', 'alice')).toBeUndefined()
})
