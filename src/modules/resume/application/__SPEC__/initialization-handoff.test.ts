import { expect, test } from 'vitest'
import { createInitializationHandoff } from '../initialization-handoff'

const draft = {
  ownerId: 'alice',
  resumeId: 'new',
  updatedAt: 'now',
  snapshot: {},
}

test('同一账户刷新仍能交接一次新稿，重新打开时必须重新读取', () => {
  const handoff = createInitializationHandoff()

  handoff.changeCreationAccount('alice')

  const remember = handoff.beginResumeInitialization('alice', 'new')!

  handoff.changeCreationAccount('alice')
  remember(draft)
  expect(handoff.takeCreatedResumeInitialization('new', 'alice')).toEqual(draft)
  remember(draft)

  expect(
    handoff.takeCreatedResumeInitialization('new', 'alice'),
  ).toBeUndefined()
})

test('切换账户再返回时清除交接结果，拒绝旧请求的迟到响应', () => {
  const handoff = createInitializationHandoff()

  handoff.changeCreationAccount('alice')

  const remember = handoff.beginResumeInitialization('alice', 'new')!

  handoff.changeCreationAccount('bob')
  handoff.changeCreationAccount('alice')
  remember(draft)

  expect(
    handoff.takeCreatedResumeInitialization('new', 'alice'),
  ).toBeUndefined()
})

test('已交接或已打开另一目标时不接收旧请求，旧目标也不能消费新稿', () => {
  const handoff = createInitializationHandoff()

  handoff.changeCreationAccount('alice')

  const previous = handoff.beginResumeInitialization('alice', 'old')!
  const remember = handoff.beginResumeInitialization('alice', 'new')!

  remember(draft)
  previous({ ...draft, resumeId: 'old' })
  expect(handoff.beginResumeInitialization('bob', 'other')).toBeUndefined()

  expect(
    handoff.takeCreatedResumeInitialization('old', 'alice'),
  ).toBeUndefined()

  expect(handoff.takeCreatedResumeInitialization('new', 'alice')).toEqual(draft)

  const late = handoff.beginResumeInitialization('alice', 'new')!

  expect(
    handoff.takeCreatedResumeInitialization('new', 'alice'),
  ).toBeUndefined()

  late(draft)

  expect(
    handoff.takeCreatedResumeInitialization('new', 'alice'),
  ).toBeUndefined()
})
