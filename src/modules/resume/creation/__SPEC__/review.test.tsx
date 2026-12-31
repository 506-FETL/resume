import { workspaceQueryClient } from '@/lib/data/query-client'
// @vitest-environment jsdom
import { load, save } from './draft-storage'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { createBlankResume } from '@/modules/import/domain/parse'
import { useCreationDraftStore as store } from '../draft-store'
import ImportPreview from '../components/import-preview'
import { ImportReview } from '../components/review/view'
import { TemplatePicker } from '../components/template-picker/view'
import { CreationJob } from '../components/job-step'

const { library, job, catalog, info } = vi.hoisted(() => ({
  library: {
    libraryOptions: [
      {
        resume_id: 'r',
        display_name: '开发简历',
        description: 'React',
        created_at: '2026-01-01',
      },
      {
        resume_id: 'failed',
        display_name: '失败副本',
        derived_status: 'failed',
      },
    ],
    loadLibraryOptions: vi.fn(),
    openDeriveFor: vi.fn(),
  },
  job: { id: 'job', jdText: '' },
  catalog: { listTemplatePage: vi.fn(), getTemplateCatalogEntry: vi.fn() },
  info: vi.fn(),
}))

vi.mock('@/modules/template/adapters/source', () => ({
  resumeTemplateSource: catalog,
}))

vi.mock('@/modules/tracker/store/job-context', () => ({
  useJobContextStore: (select: (s: object) => unknown) =>
    select({ context: job }),
}))

vi.mock('@/modules/resume/library/store/library/queries', () => ({
  libraryQuery: (_owner: unknown, _filter: unknown, search: string) => ({
    queryKey: ['jobs', search],
    initialPageParam: 0,
    getNextPageParam: () => undefined,
    queryFn: async () => {
      await library.loadLibraryOptions()

      return { items: search === 'missing' ? [] : library.libraryOptions }
    },
  }),
}))

vi.mock('@/modules/resume/library/store', () => ({
  default: Object.assign((select: (s: object) => unknown) => select(library), {
    getState: () => library,
  }),
}))

vi.mock('@/modules/identity/store', () => ({
  default: (select: (s: object) => unknown) =>
    select({ currentUser: { id: 'user' } }),
}))

vi.mock('sonner', () => ({ toast: { info } }))

vi.mock('@/hooks/rendering/use-reduced-motion', () => ({
  useReducedMotion: () => true,
}))

const state = store.getState
const draft = () => state().draft

beforeEach(async () => {
  workspaceQueryClient.clear()
  vi.clearAllMocks()
  await state().load('user')
  await state().discard()

  state().patch({
    content: createBlankResume(),
    sourceText: '原始导入文本',
    sourceName: '实习简历.docx',
  })
})

afterEach(() => {
  cleanup()
  Reflect.deleteProperty(Element.prototype, 'scrollTo')
})

async function choose(label: string, option: RegExp) {
  fireEvent.keyDown(await screen.findByRole('combobox', { name: label }), {
    key: 'ArrowDown',
  })

  fireEvent.click(await screen.findByRole('option', { name: option }))
}

async function enter(label: string, value: string) {
  fireEvent.change(await screen.findByLabelText(label), { target: { value } })
}

async function click(name: string | RegExp) {
  fireEvent.click(await screen.findByRole('button', { name }))
}

test('校对导入内容可修改姓名、分配段落、跨栏目移动和删除，保留原始文本', async () => {
  Object.assign(Element.prototype, { scrollTo: vi.fn() })
  state().patch({ unassignedText: '未归类内容' })
  render(<ImportPreview />)
  await click('对照原文')
  expect(screen.queryByText('原始导入文本')).toBeNull()
  await click('修改内容')

  const before = draft().content!

  await enter('姓名', '测试姓名')
  expect(draft().content?.basics.name).toBe('测试姓名')
  expect(before.basics.name).toBe('')
  expect(draft().content?.work_experience).toBe(before.work_experience)
  await enter('未归类内容', '第一行\n第二行')
  await choose('未归类内容放入模块', /工作经历/)
  await click('移入所选模块')
  expect(draft().unassignedText).toBe('')
  await enter('公司', '示例公司')
  await enter('岗位', '开发')
  await enter('起止时间开始', '2025-01')
  await enter('起止时间结束', '至今')
  await enter('工作内容', '维护 <工具>')
  await choose('移动第1条到其他模块', /实习经历/)
  await screen.findByLabelText('实习内容')
  expect(draft().content?.work_experience.items).toHaveLength(0)

  const row = draft().content?.internship_experience.items[0]

  expect(row).toMatchObject({
    companyName: '示例公司',
    position: '开发',
    internshipDuration: ['2025-01', '至今'],
    hidden: false,
  })

  expect(row?.internshipInfo).toContain('&lt;工具&gt;')
  await click('添加一条')
  expect(draft().content?.internship_experience.items).toHaveLength(2)
  await click('删除第2条')
  expect(draft().content?.internship_experience.items).toHaveLength(1)
  await click('完成修改')
  expect(draft().sourceText).toBe('原始导入文本')
})

test('无匹配段落可追加到自我评价，教育背景可选学历但不提供跨模块移动', async () => {
  state().patch({ unassignedText: '用户访谈' })
  render(<ImportReview />)
  await click('移入所选模块')
  expect(draft().content?.self_evaluation.content).toContain('用户访谈')
  await choose('编辑模块', /教育背景/)
  await click('添加一条')
  await choose('学历', /本科/)
  expect(draft().content?.edu_background.items[0].degree).toBe('本科')
  expect(screen.queryByRole('combobox', { name: /移动第/ })).toBeNull()

  expect(screen.getByLabelText('学校')).toBeEnabled()
})

const item = {
  templateId: 'one',
  name: '简约',
  currentVersion: 1,
  previews: [],
  defaultExample: { exampleId: 'example', version: 1 },
}

const selection = {
  template: { templateId: item.templateId, templateVersion: 1 },
  name: item.name,
  example: item.defaultExample,
}

const showPicker = () => {
  const onCreate = vi.fn()

  render(
    <TemplatePicker
      busy={false}
      formRef={null}
      formId='details'
      onCreate={onCreate}
    />,
  )

  return onCreate
}

test('模板加载失败重试，翻页保留已选模板，填写简历信息后返回时回焦', async () => {
  state().setStep('template')

  catalog.listTemplatePage
    .mockRejectedValueOnce(new Error('加载失败'))
    .mockResolvedValueOnce({ items: [item], nextOffset: 1 })
    .mockResolvedValueOnce({
      items: [{ ...item, templateId: 'two', name: '正式' }],
      nextOffset: null,
    })

  const submit = showPicker()

  await click('重试')
  await click('选择简约')
  expect(draft().selectedTemplate).toEqual(selection)
  await click('更多模板')
  await screen.findByRole('button', { name: '选择正式' })
  expect(catalog.listTemplatePage).toHaveBeenLastCalledWith({ offset: 1 })

  expect(screen.getByRole('button', { name: '选择简约' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )

  act(() => state().setStep('details'))
  await enter('简历名称', '设计师')
  await enter('描述（选填）', '校招')
  fireEvent.submit(document.getElementById('details')!)
  expect(submit).toHaveBeenCalledOnce()
  expect(draft()).toMatchObject({ displayName: '设计师', description: '校招' })
  act(() => state().setStep('template'))

  await waitFor(() =>
    expect(screen.getByRole('button', { name: '选择简约' })).toHaveFocus(),
  )
})

test.each([true, false])(
  '页外模板读取失败后按版本重试，版本匹配为 %s',
  async (matches) => {
    state().patch({ selectedTemplate: selection })
    state().setStep('details')

    catalog.listTemplatePage.mockResolvedValueOnce({
      items: [],
      nextOffset: null,
    })

    catalog.getTemplateCatalogEntry
      .mockRejectedValueOnce(new Error('请求失败'))
      .mockResolvedValueOnce({
        listed: true,
        item: { ...item, currentVersion: matches ? 1 : 2 },
      })

    showPicker()
    await click('重试加载模板')

    expect(catalog.getTemplateCatalogEntry).toHaveBeenCalledTimes(2)
    expect(catalog.getTemplateCatalogEntry).toHaveBeenLastCalledWith('one')

    if (matches) await screen.findByText('此示例暂未提供预览')
    else await screen.findByText('找不到所选版本的预览。')

    expect(draft().selectedTemplate).toEqual(selection)
  },
)

test('按岗位改写排除失败的副本，岗位缺少描述时保留选择器', async () => {
  const close = vi.fn()

  library.loadLibraryOptions.mockRejectedValueOnce(new Error('暂时离线'))

  const { rerender } = render(
    <MemoryRouter>
      <CreationJob onClose={close} />
    </MemoryRouter>,
  )

  await click('重新加载')
  await screen.findByText('开发简历')
  expect(library.loadLibraryOptions).toHaveBeenCalledTimes(2)
  expect(screen.queryByText('失败副本')).toBeNull()
  await enter('搜索简历', 'missing')
  await waitFor(() => expect(screen.queryByText('开发简历')).toBeNull())
  await enter('搜索简历', ' react ')
  await click(/开发简历/)
  expect(info).toHaveBeenCalledWith('请先在岗位中补充职位描述')
  expect(close).not.toHaveBeenCalled()
  job.jdText = '开发'

  rerender(
    <MemoryRouter>
      <CreationJob onClose={close} />
    </MemoryRouter>,
  )

  await click(/开发简历/)
  expect(close).toHaveBeenCalledOnce()
  expect(library.openDeriveFor).toHaveBeenCalledWith('r')
})

test('草稿写入失败后可恢复，删除失败重新显示原始文本', async () => {
  await state().persist()
  save.mockRejectedValueOnce(new Error('容量不足'))
  await expect(state().persist()).rejects.toThrow('草稿保存失败')
  expect(state().saveError).toContain('复制原文')
  await state().persist()
  expect(state().saveError).toBeNull()
  save.mockRejectedValueOnce(new Error('删除失败'))

  await expect(state().discard()).rejects.toThrow('草稿未能清除，请重试')

  expect(draft().sourceText).toBe('原始导入文本')
  expect(state().saveError).toBeTruthy()
})

test('切换账户读取失败后不泄露旧文或覆盖未读草稿，重读成功后可保存', async () => {
  load.mockRejectedValueOnce(new Error('读取失败'))
  await state().load('other')

  expect(save).toHaveBeenCalledWith(
    'user',
    expect.objectContaining({ sourceText: '原始导入文本' }),
  )

  expect(state().ready).toBe(false)
  expect(state().loadError).toContain('无法读取本地草稿')
  expect(draft().sourceText).toBe('')

  await expect(state().persist({ sourceText: '过早输入' })).rejects.toThrow(
    '草稿尚未读取成功',
  )

  expect(save).not.toHaveBeenCalledWith('other', expect.anything())
  load.mockResolvedValueOnce({ ...draft(), sourceText: '已存草稿' })
  await state().load('other')
  expect(state().ready).toBe(true)
  expect(state().loadError).toBeNull()
  expect(draft().sourceText).toBe('已存草稿')
  state().patch({ sourceText: '新账户内容' })
  await state().persist()

  expect(save).toHaveBeenLastCalledWith(
    'other',
    expect.objectContaining({ sourceText: '新账户内容' }),
  )

  expect(state().saveError).toBeNull()
})

test('再次编辑会保存最新内容并开始新的创建操作', async () => {
  await state().persist({ operationId: 'first' })
  state().patch({ sourceText: '更新后的原文' })
  await state().persist()
  expect(draft().operationId).toBeUndefined()

  expect(save.mock.calls.at(-1)?.[1]).toMatchObject({
    sourceText: '更新后的原文',
  })
})
