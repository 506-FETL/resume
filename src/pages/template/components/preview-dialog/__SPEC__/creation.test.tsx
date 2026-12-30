// @vitest-environment jsdom
import { workspaceQueryClient } from '@/lib/data/query-client'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { useTemplatePageStore as page } from '../../../store'
import Preview from '..'

const api = vi.hoisted(() => ({
  mobile: false,
  failed: false,
  retry: vi.fn(),
  read: vi.fn(),

  prepare: vi.fn(),
  save: vi.fn(),
  evidence: vi.fn(),
  open: vi.fn(),
  invalidate: vi.fn(),
}))

vi.mock('@/modules/template/adapters/source', () => ({
  resumeTemplateSource: {
    getTemplateCatalogEntry: api.read,
    getTemplateVersion: async () => ({}),
    getExample: async () => ({}),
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

vi.mock('@/modules/resume/creation/template/browser-persistence', () => ({
  persistPreparedResume: api.save,
}))

vi.mock('@/modules/resume/creation/template/prepare', () => ({
  prepareTemplateResume: api.prepare,
}))

vi.mock('@/modules/optimization/adapters/evidence-service', () => ({
  collectSectionEvidence: () => [],
  recordPreparationEvidence: api.evidence,
}))

vi.mock('@/modules/resume/library/store', () => ({
  default: { getState: () => ({ invalidateLibrary: api.invalidate }) },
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
  workspaceQueryClient.clear()
  api.mobile = false
  api.failed = false
  api.read.mockResolvedValue({ listed: true, item })
  api.prepare.mockResolvedValue({ snapshot: {} })
  api.evidence.mockResolvedValue(undefined)
  page.setState(page.getInitialState())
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

  const key = ['template-catalog', 'cards', '简约']

  workspaceQueryClient.setQueryData(key, { pages: [] })
  start(trigger)
  fireEvent.click(await screen.findByRole('button', { name: '重试' }))
  expect(await screen.findByText(/发布信息已更新/)).toBeInTheDocument()

  expect(api.read.mock.calls).toEqual([['style'], ['style']])
  expect(workspaceQueryClient.getQueryState(key)?.isInvalidated).toBe(true)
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

test('名称和描述只在当前表单编辑，失败可重试，成功后打开新简历', async () => {
  api.prepare.mockImplementation(async (input) => ({
    ...input,
    snapshot: {},
    ownerId: 'u',
    resumeId: input.operationId,
  }))

  api.save
    .mockRejectedValueOnce(Error('网络中断'))
    .mockImplementationOnce(async (input) => ({ ...input, type: 'default' }))

  await details()

  const name = screen.getByLabelText('简历名称')

  fireEvent.change(name, { target: { value: '开发简历' } })

  fireEvent.change(screen.getByLabelText('描述（选填）'), {
    target: { value: '描述' },
  })

  fireEvent.click(button('创建简历'))
  await screen.findByText('网络中断')
  expect(name).toHaveValue('开发简历')
  expect(api.open).not.toHaveBeenCalled()
  fireEvent.click(button('创建简历'))
  await waitFor(() => expect(api.open).toHaveBeenCalledOnce())

  const first = api.save.mock.calls[0][0]

  expect(first).toMatchObject({
    displayName: '开发简历',
    description: '描述',
    operationId: expect.any(String),
  })

  expect(api.save.mock.calls[1][0].operationId).toBe(first.operationId)
  expect(api.invalidate).toHaveBeenCalledExactlyOnceWith('on-next-visit')
  expect(api.evidence).toHaveBeenCalledOnce()
})
