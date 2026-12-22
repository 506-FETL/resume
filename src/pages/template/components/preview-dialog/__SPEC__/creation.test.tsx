// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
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
  save: vi.fn(),
  evidence: vi.fn(),
  open: vi.fn(),
  beforeWrite: vi.fn(),
}))

vi.mock('@/modules/template/adapters/source', () => ({
  resumeTemplateSource: { getTemplateCatalogEntry: api.read },
}))

vi.mock('@/store/resume-template/gallery-catalog', () => ({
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

vi.mock('@/modules/optimization/adapters/preparation/storage', () => ({
  preparationScope: (owner: string) => owner,
  loadTemplateCreationDraft: api.load,
  saveTemplateCreationDraft: api.store,
}))

vi.mock('../../../store/submit-creation', () => ({
  saveTemplateResume: api.save,
  recordExampleEvidence: api.evidence,
  openCreatedResume: api.open,
  failedBeforeWrite: api.beforeWrite,
}))

vi.mock('../../example-preview', () => ({ default: () => null }))

vi.mock('@/flows/template/catalog/hooks/use-template-preview', () => ({
  useTemplatePreview: () => ({ url: null }),
}))

vi.mock('@/store/resume/current', () => ({
  default: (select: (s: object) => unknown) => select({ resumeId: null }),
}))

vi.mock('@/store/user', async () => {
  const { create } = await import('zustand')

  return {
    default: create(() => ({
      currentUser: { id: 'u' },
      authStatus: 'authenticated',
    })),
  }
})

vi.mock('@/store/resume-template', async () => {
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
  page.setState(page.getInitialState())
  creation.setState(creation.getInitialState())
})

afterEach(() => {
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

test('提交前失败解除锁定，回执丢失时复用原操作，确认成功才清草稿和导航', async () => {
  api.save
    .mockRejectedValueOnce(Error('模板失效'))
    .mockRejectedValueOnce(Error('回执丢失'))
    .mockResolvedValueOnce({ resumeId: 'new' })

  api.beforeWrite.mockReturnValueOnce(true).mockReturnValueOnce(false)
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
  fireEvent.click(button('确认创建结果'))

  await waitFor(() =>
    expect(api.open).toHaveBeenCalledWith({ resumeId: 'new' }),
  )

  const [first, second, third] = api.save.mock.calls.map(([op]) => op)

  expect(first.operationId).not.toBe(second.operationId)
  expect(second).toEqual(third)

  expect(second).toMatchObject({
    displayName: '开发简历',
    description: '后端',
    mode: 'cloud',
    example,
  })

  expect(api.evidence).toHaveBeenCalledExactlyOnceWith({ resumeId: 'new' }, 'u')
  expect(api.store).toHaveBeenLastCalledWith('u:style@1', null)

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
