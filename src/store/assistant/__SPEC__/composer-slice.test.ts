// @vitest-environment jsdom
import { expect, test } from 'vitest'
import { createStore } from 'zustand'
import { createComposerSlice } from '../slices/composer-slice'

test('助手保留回焦能力，状态不强引用已经移除的来源按钮', () => {
  const store = createStore(createComposerSlice)
  const trigger = document.createElement('button')
  const source = { sourceId: 'one', versionId: 'v1', name: '合成资料' }

  store.getState().openSourceViewer(source, trigger)

  const reference = store.getState().sourceViewer?.returnFocus

  expect(reference).toBeInstanceOf(WeakRef)
  expect(reference?.deref()).toBe(trigger)
})
