// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { useTemplatePageStore as page } from '../../../store'
import { useTemplateCreationDraftStore as creation } from '../../../store/creation'
import Preview from '..'

const api = vi.hoisted(() => ({
  mobile: false,
  failed: false,
  retry: vi.fn(),
  read: vi.fn(),
  refresh: vi.fn(),
  load: vi.fn(),
  store: vi.fn(),
  prepare: vi.fn(),
  save: vi.fn(),
  evidence: vi.fn(),
  open: vi.fn(),
  readResult: vi.fn(),
  add: vi.fn(),
}))

vi.mock('@/modules/template/adapters/source', () => ({
  resumeTemplateSource: { getTemplateCatalogEntry: api.read },
}))

vi.mock('@/modules/template/store/gallery-catalog', () => ({
  useTemplateGalleryCatalog: {
    getState: () => ({ catalogQuery: { offset: 5 }, loadCatalog: api.refresh }),
  },
}))

vi.mock('@/hooks/viewport/use-mobile', () => ({
  useIsMobile: () => api.mobile,
}))

vi.mock('@/hooks/rendering/use-reduced-motion', () => ({
  useReducedMotion: () => true,
}))

vi.mock('../../../hooks/use-preview-drawer', () => ({
  usePreviewDrawer: () => ({
    drawer: null,
    failed: api.failed,
    retry: api.retry,
  }),
}))

vi.mock('@/modules/resume/creation/adapters/drafts', async (original) => ({
  ...(await original<
    typeof import('@/modules/resume/creation/adapters/drafts')
  >()),
  openTemplateCreationDraft: async (key: string) => ({
    draft: await api.load(key),
    save: (draft: unknown) => api.store(key, draft),
  }),
}))

vi.mock('@/modules/resume/creation/store', () => ({
  useResumeCreationStore: { getState: () => ({ submit: api.save }) },
}))

vi.mock('@/modules/resume/creation/template/browser-persistence', () => ({
  readCreationResult: api.readResult,
}))

vi.mock('@/modules/resume/creation/template/prepare', () => ({
  prepareTemplateResume: api.prepare,
}))

vi.mock('@/modules/optimization/adapters/evidence-service', () => ({
  collectSectionEvidence: () => [],
  recordPreparationEvidence: api.evidence,
}))

vi.mock('@/modules/resume/library/store', () => ({
  default: { getState: () => ({ addResume: api.add }) },
}))

vi.mock('../../example-preview', () => ({ default: () => null }))

vi.mock('@/modules/template/flows/catalog/hooks/use-template-preview', () => ({
  useTemplatePreview: () => ({ url: null }),
}))

vi.mock('@/modules/resume/store/current', () => ({
  default: Object.assign(
    (select: (s: object) => unknown) => select({ resumeId: null }),
    { getState: () => ({ setCurrentResume: api.open }) },
  ),
}))

vi.mock('@/modules/identity/store', async () => {
  const { create } = await import('zustand')

  return {
    default: create(() => ({
      currentUser: { id: 'u' },
      authStatus: 'authenticated',
    })),
  }
})

vi.mock('@/modules/template/store', async () => {
  const { create } = await import('zustand')

  return {
    useResumeTemplateStore: create(() => ({
      definitions: { 'style@1': { status: 'ready' } },
      examples: { 'sample@2': { status: 'ready' } },
      loadDefinition: vi.fn(),
      loadExample: vi.fn(),
    })),
  }
})

const example = { exampleId: 'sample', version: 2 }

const item = {
  templateId: 'style',
  currentVersion: 1,
  name: '简约',
  description: '',
  category: { style: 'simple', layout: 'single' },
  defaultExample: example,
  defaultPreview: {
    asset: {
      hash: 'img',
      mimeType: 'image/png',
      width: 300,
      height: 420,
      byteLength: 500,
    },
  },
  examples: [{ ...example, name: '示例', description: '' }],
  previews: [],
} as const

function Route() {
  const location = useLocation()

  return (
    <output data-testid='route'>{location.pathname + location.search}</output>
  )
}

beforeEach(() => {
  vi.resetAllMocks()
  api.mobile = false
  api.failed = false
  api.read.mockResolvedValue({ listed: true, item })
  api.prepare.mockResolvedValue({ snapshot: {} })
  api.evidence.mockResolvedValue(undefined)
  page.setState(page.getInitialState())
  creation.setState(creation.getInitialState())
})

afterEach(() => {
  cleanup()
  document.body.replaceChildren()
})

function start(trigger: HTMLButtonElement | null = null) {
  page.getState().showPreview(item, example, trigger)

  render(
    <MemoryRouter>
      <Preview />
      <Route />
    </MemoryRouter>,
  )
}

const button = (name: string) => screen.getByRole('button', { name })

async function details() {
  start()

  await waitFor(() => expect(button('使用此模板')).toBeEnabled(), {
    timeout: 3000,
  })

  fireEvent.click(button('使用此模板'))
  await waitFor(() => expect(button('创建简历')).toBeEnabled())
  expect(api.save).not.toHaveBeenCalled()
}

test('首次加载失败可强制重试，发布版本变化后刷新原列表并回焦', async () => {
  const trigger = document.createElement('button')

  document.body.append(trigger)

  api.read.mockRejectedValueOnce(Error('离线')).mockResolvedValueOnce({
    listed: true,
    item: { ...item, currentVersion: 2 },
  })

  start(trigger)
  fireEvent.click(await screen.findByRole('button', { name: '重试' }))
  expect(await screen.findByText(/发布信息已更新/)).toBeInTheDocument()

  expect(api.read.mock.calls).toEqual([
    ['style', { force: false }],
    ['style', { force: true }],
  ])

  expect(api.refresh).toHaveBeenCalledWith({ offset: 5 }, true)
  fireEvent.click(button('返回列表'))
  await waitFor(() => expect(trigger).toHaveFocus())
})

test('手机端抽屉分包失败时允许重试，Esc 取消后回到目录首个筛选项', () => {
  api.mobile = true
  api.failed = true

  const root = document.createElement('div')

  root.className = 'template-directory'
  root.innerHTML = '<header><button>筛选</button></header>'
  document.body.append(root)
  start()
  fireEvent.click(button('重试'))
  expect(api.retry).toHaveBeenCalledOnce()
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(page.getState().previewOpen).toBe(false)
  expect(root.querySelector('button')).toHaveFocus()
})

test('连续编辑后立即离开输入框，只保存一次最终草稿', async () => {
  await details()

  const name = screen.getByLabelText('简历名称')

  fireEvent.change(name, { target: { value: '开发' } })
  fireEvent.change(name, { target: { value: '开发简历' } })
  fireEvent.blur(name)

  await waitFor(() =>
    expect(api.store).toHaveBeenCalledWith('account:u:style@1', {
      displayName: '开发简历',
      description: '',
    }),
  )

  expect(api.store).toHaveBeenCalledOnce()
})

test('输入框仍有焦点时按 Esc 退出，切换模板后仍能恢复最后的修改', async () => {
  const saved = new Map<string, unknown>()

  api.load.mockImplementation(async (key) => saved.get(key))
  api.store.mockImplementation(async (key, draft) => saved.set(key, draft))
  await details()

  const name = screen.getByLabelText('简历名称')

  act(() => name.focus())
  fireEvent.change(name, { target: { value: '市场策划' } })
  fireEvent.keyDown(name, { key: 'Escape' })
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

  await creation.getState().load('account:u:other@1')
  await creation.getState().load('account:u:style@1')
  expect(creation.getState().draft.displayName).toBe('市场策划')
  expect(api.store).toHaveBeenCalledOnce()
})

test('停笔后焦点仍在输入框，刷新后重新打开原模板能恢复最后一笔', async () => {
  const saved = new Map<string, unknown>()

  api.load.mockImplementation(async (key) => saved.get(key))
  api.store.mockImplementation(async (key, draft) => saved.set(key, draft))
  await details()

  const name = screen.getByLabelText('简历名称')

  act(() => name.focus())
  fireEvent.change(name, { target: { value: '校园' } })
  fireEvent.change(name, { target: { value: '校园招聘' } })
  expect(api.store).not.toHaveBeenCalled()
  await waitFor(() => expect(api.store).toHaveBeenCalledOnce())
  expect(name).toHaveFocus()

  await act(async () => {
    creation.setState(creation.getInitialState())
    await creation.getState().load('account:other:style@1')
    expect(creation.getState().draft.displayName).toBe('示例简历')
    await creation.getState().load('account:u:style@1')
  })

  expect(name).toHaveValue('校园招聘')
})

test.each(['成功', '失败'])(
  '普通创建清理失败、补记进度%s，重试不再读取和登记示例',
  async (checkpoint) => {
    api.save.mockImplementationOnce(async ({ operationId }) => {
      const result = {
        resumeId: operationId,
        mode: 'cloud',
        type: 'default',
        displayName: '已保存',
      }

      api.readResult.mockResolvedValue(result)

      return { status: 'created', result, prepared: { snapshot: {} } }
    })

    api.store
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('清理失败'))

    if (checkpoint === '失败')
      api.store.mockRejectedValueOnce(new Error('无法写入'))

    await details()
    fireEvent.click(button('创建简历'))

    await screen.findByText(
      checkpoint === '失败' ? /无法保存清理进度/ : /草稿未清除/,
    )

    expect(api.open).not.toHaveBeenCalled()
    expect(api.evidence).toHaveBeenCalledOnce()

    const id = api.save.mock.calls[0][0].operationId

    fireEvent.click(button('确认创建结果'))
    await waitFor(() => expect(api.open).toHaveBeenCalledWith(id, 'default'))
    expect(api.readResult).toHaveBeenCalledOnce()
    expect(api.save).toHaveBeenCalledOnce()
    expect(api.prepare).not.toHaveBeenCalled()
    expect(api.evidence).toHaveBeenCalledOnce()
    expect(api.store).toHaveBeenLastCalledWith('account:u:style@1', null)
  },
)

test('提交前失败解除锁定，回执丢失时复用原操作，确认成功才清草稿和导航', async () => {
  api.save
    .mockResolvedValueOnce({ status: 'not-written', reason: Error('模板失效') })
    .mockResolvedValueOnce({ status: 'uncertain', reason: Error('回执丢失') })

  await details()
  fireEvent.click(button('返回预览'))
  expect(button('使用此模板')).toHaveFocus()
  fireEvent.click(button('使用此模板'))

  const name = screen.getByLabelText('简历名称')

  fireEvent.focus(name)
  fireEvent.change(name, { target: { value: ' 开发简历 ' } })

  fireEvent.change(screen.getByLabelText('描述（选填）'), {
    target: { value: ' 后端 ' },
  })

  fireEvent.click(button('创建简历'))
  await screen.findByText('模板失效')
  expect(name).toBeEnabled()
  fireEvent.click(button('创建简历'))
  await screen.findByText('回执丢失')
  expect(name).toBeDisabled()
  expect(api.open).not.toHaveBeenCalled()

  const [first, second] = api.save.mock.calls.map(([op]) => op)
  const id = second.operationId

  expect(first.operationId).not.toBe(id)
  expect(creation.getState().draft.operation).toEqual(second)

  api.readResult.mockResolvedValueOnce(null).mockResolvedValue({
    resumeId: id,
    mode: 'cloud',
    type: 'default',
    displayName: '已保存',
  })

  fireEvent.click(button('确认创建结果'))
  await screen.findByText(/暂未查到这份简历/)
  expect(name).toBeDisabled()
  expect(api.open).not.toHaveBeenCalled()
  expect(api.evidence).not.toHaveBeenCalled()
  expect(creation.getState().draft.operation).toEqual(second)
  api.prepare.mockRejectedValueOnce(new Error('示例资源未加载'))
  fireEvent.click(button('确认创建结果'))
  await screen.findByText(/简历已创建，示例检查记录尚未保存/)
  expect(creation.getState().draft.operation).toEqual(second)
  expect(api.evidence).not.toHaveBeenCalled()
  expect(api.open).not.toHaveBeenCalled()

  fireEvent.click(button('确认创建结果'))
  await waitFor(() => expect(api.open).toHaveBeenCalledWith(id, 'default'))

  expect(api.save).toHaveBeenCalledTimes(2)

  const target = { operationId: id, resumeId: id, ownerId: 'u', mode: 'cloud' }

  expect(api.readResult.mock.calls).toEqual([[target], [target], [target]])

  expect(second).toMatchObject({
    displayName: '开发简历',
    description: '后端',
    mode: 'cloud',
    example,
  })

  expect(api.evidence).toHaveBeenCalledExactlyOnceWith(
    id,
    'u',
    expect.any(Array),
    expect.any(String),
  )

  expect(api.add).toHaveBeenCalledWith(
    expect.objectContaining({ resume_id: id, display_name: '已保存' }),
  )

  expect(api.store).toHaveBeenLastCalledWith('account:u:style@1', null)

  expect(screen.getByTestId('route')).toHaveTextContent(
    '/resume/editor?prepare=1',
  )
})

test('关闭预览后旧保存回执不写入来源、不打开编辑器，保留操作供重试', async () => {
  let finish!: () => void

  const pending = new Promise<void>((done) => {
    finish = done
  })

  api.save.mockReturnValue(pending)
  await details()
  fireEvent.click(button('创建简历'))
  await waitFor(() => expect(api.save).toHaveBeenCalledOnce())
  act(() => page.getState().setPreviewOpen(false))

  await act(async () => {
    finish()
    await pending
  })

  expect(api.evidence).not.toHaveBeenCalled()
  expect(api.open).not.toHaveBeenCalled()
  expect(creation.getState().draft.operation).toBeDefined()
})

test('草稿读写失败有明确提示，重试成功清除错误', async () => {
  api.load.mockRejectedValueOnce(Error())
  await creation.getState().load('local')
  expect(creation.getState().saveError).toMatch(/无法读取/)
  await creation.getState().load('local')
  api.store.mockRejectedValueOnce(Error())
  await expect(creation.getState().persist()).rejects.toThrow('保存失败')
  expect(creation.getState().saveError).toMatch(/未能保存/)
  await creation.getState().persist()
  expect(creation.getState().saveError).toBeNull()
})
