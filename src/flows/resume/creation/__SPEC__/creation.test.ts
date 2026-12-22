import { beforeEach, describe, expect, it, vi } from 'vitest'
import { hasResumeContent } from '@/modules/import/adapters/mapping'
import { useCreationDraftStore } from '../store'
import {
  openCreationEntry,
  prepareProfileDraft,
} from '../hooks/use-creation-flow/profile'
import { creationName, resumeDraftStep } from '../utils'

vi.mock('@/modules/optimization/adapters/preparation/storage', () => ({
  loadImportDraft: vi.fn(async () => null),
  saveImportDraft: vi.fn(async () => {}),
}))

describe('创建简历的入口和草稿', () => {
  const state = useCreationDraftStore.getState

  beforeEach(async () => {
    await state().load('guest')
    await state().discard()
  })

  it('空白简历无示例内容，继续创建仍进入模板选择', () => {
    openCreationEntry('blank')

    const { draft, step } = state()

    expect(step).toBe('template')
    expect(resumeDraftStep(draft)).toBe('template')
    expect(draft.contentSource).toBe('blank')
    expect(hasResumeContent(draft.content!)).toBe(false)
    expect(draft.content?.basics.name).toBe('')
    expect(draft.content?.visibility?.work_experience).toBe(false)
    expect(draft.content?.visibility?.project_experience).toBe(false)
    expect(creationName(draft)).toBe('我的简历')
  })

  it('示例仍有独立标记和示例姓名', () => {
    openCreationEntry('profile')
    expect(state().step).toBe('profile')
    prepareProfileDraft()

    const { draft } = state()

    expect(draft.contentSource).toBe('profile')
    expect(draft.content?.basics.name).toBe('示例用户')
    expect(creationName(draft)).toBe('示例简历')
  })

  it('从快捷入口恢复导入，已有未确认的提交不能被其他入口覆盖', () => {
    openCreationEntry('import')
    expect(state().step).toBe('import')

    state().patch({
      sourceText: '张三',
      contentSource: 'import',
      sourceName: '设计师.docx',
    })

    expect(creationName(state().draft)).toBe('设计师')
    openCreationEntry('profile')
    expect(state().step).toBe('choose')
    openCreationEntry('blank')
    expect(state().step).toBe('choose')
    expect(state().draft.sourceText).toBe('张三')

    state().patch({
      creation: {
        operationId: 'existing',
        displayName: '已提交',
        mode: 'local',
        submitted: true,
      },
    })

    openCreationEntry('profile')
    expect(state().step).toBe('choose')
    openCreationEntry('resume')
    expect(state().step).toBe('details')
    expect(state().draft.creation?.operationId).toBe('existing')
  })
})
