// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest'
import useResumeConfigStore from '../config'
import useResumeStore from '../form'

const state = useResumeStore.getState

afterEach(() => {
  useResumeStore.setState(useResumeStore.getInitialState(), true)
  useResumeConfigStore.getState().resetConfig()
})

it('切换折叠板块仅修改本地界面状态', () => {
  state().setSectionOpen('work_experience', true)
  state().setSectionOpen('work_experience', true)
  state().setSectionOpen('basics', false)
  expect(state().openSections).toEqual(['work_experience'])
  expect(state().activeTabId).toBe('work_experience')
  state().setSectionOpen('work_experience', false)
  state().updateActiveTabId('job_intent')

  expect(state()).toMatchObject({
    openSections: [],
    activeTabId: 'job_intent',
    pendingChanges: false,
  })
})

it('未打开文档时重置表单，不产生模板绑定或待保存的改动', () => {
  useResumeStore.setState({
    basics: { ...state().basics, name: '未保存' },
  })

  state().resetToDefaults()

  expect(state().basics).toEqual(useResumeStore.getInitialState().basics)
  expect(state().templateBinding).toBeUndefined()
  expect(state().pendingChanges).toBe(false)
  expect(state().capturePersistRequest()).toBeNull()
})
