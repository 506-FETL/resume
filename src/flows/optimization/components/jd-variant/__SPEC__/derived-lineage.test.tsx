// @vitest-environment jsdom
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
} from '@testing-library/react'
import { it, expect, vi } from 'vitest'
import { useVariantLineage } from '../hooks/use-lineage'
import { VariantLineageTreeDialog } from '../components/lineage-dialog'
import { VariantLineagePath } from '../components/lineage-tree'
import type { VariantTreeNode } from '../types'

const api = vi.hoisted(() => ({
  local: vi.fn(),
  cloud: vi.fn(),
  user: vi.fn(),
  resumes: vi.fn(),
  change: vi.fn(),
}))

vi.mock('@/modules/optimization/adapters/indexeddb/lineage', () => ({
  fetchOfflineVariantTree: api.local,
}))

vi.mock('@/modules/resume/adapters/indexeddb', () => ({
  isOfflineResumeId: (id: string) => id.startsWith('local:'),
}))

vi.mock('@/modules/optimization/adapters/variant', () => ({
  fetchVariantTree: api.cloud,
}))

vi.mock('@/store/user', () => ({ default: { subscribe: api.user } }))

vi.mock('@/store/resume-library', () => ({
  default: { subscribe: api.resumes },
}))

vi.mock('@/modules/resume/application/read-events', () => ({
  subscribeResumeReadChanges: api.change,
}))

function node(id: string, children: VariantTreeNode[] = []): VariantTreeNode {
  return {
    resumeId: id,
    displayName: '简历' + id,
    derivedStatus: 'ready',
    generatedAt: null,
    jdSnippet: '岗位描述',
    matchRate: 0.756,
    children,
  }
}

it('路径只展示当前节点的祖先，来源不存在时回退为空状态', () => {
  const tree = node('A', [node('B'), node('C', [node('D')])])

  const { rerender } = render(
    <VariantLineagePath tree={tree} currentResumeId='D' />,
  )

  expect(screen.getAllByRole('listitem').map((el) => el.textContent)).toEqual([
    expect.stringContaining('简历A'),
    expect.stringContaining('简历C'),
    expect.stringContaining('简历D'),
  ])

  expect(screen.getAllByLabelText('关键词覆盖率 76%')).toHaveLength(3)
  rerender(<VariantLineagePath tree={tree} currentResumeId='未知' />)
  expect(screen.getByText('暂无派生关系')).toBeInTheDocument()
})

it('本地关系读取失败后可重试，打开其他版本后关闭弹窗', async () => {
  api.local
    .mockRejectedValueOnce(new Error('本地读取失败'))
    .mockResolvedValueOnce({ root: node('A', [node('B')]) })

  const onOpen = vi.fn()
  const close = vi.fn()

  render(
    <VariantLineageTreeDialog
      open
      onOpenChange={close}
      rootResumeId='local:A'
      currentResumeId='A'
      onOpen={onOpen}
    />,
  )

  expect(await screen.findByRole('alert')).toHaveTextContent('本地读取失败')
  fireEvent.click(screen.getByRole('button', { name: '重新加载' }))
  fireEvent.click(await screen.findByRole('button', { name: '打开 简历B' }))
  expect(onOpen).toHaveBeenCalledWith('B')
  expect(close).toHaveBeenCalledWith(false)
})

it('同目标复用请求，切换账户后旧响应失效，刷新失败保留最近一次结果', async () => {
  api.cloud.mockClear()

  let finish!: (result: unknown) => void

  api.cloud
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve
        }),
    )
    .mockResolvedValueOnce({ root: node('B') })

  const { result } = renderHook(() => [
    useVariantLineage('shared'),
    useVariantLineage('shared'),
  ])

  expect(api.cloud).toHaveBeenCalledOnce()

  await act(async () => {
    api.user.mock.calls[0][0](
      { currentUser: { id: 'B' } },
      { currentUser: { id: 'A' } },
    )
  })

  await act(async () => {
    finish({ root: node('A') })
  })

  expect(result.current.map((state) => state.tree?.resumeId)).toEqual([
    'B',
    'B',
  ])

  api.cloud.mockRejectedValueOnce(new Error('刷新失败'))
  await act(() => result.current[0].refresh())

  expect(result.current[1]).toMatchObject({
    tree: { resumeId: 'B' },
    error: '刷新失败',
    loading: false,
  })
})
