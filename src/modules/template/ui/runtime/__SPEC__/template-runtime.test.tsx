// @vitest-environment jsdom
import { act, render, renderHook, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { DEFAULT_RESUME_APPEARANCE } from '@/modules/resume/contracts/schema/config/appearance'
import { createTemplateStyleEnvironment } from '@/modules/template/domain/declarative/styles/styles'
import type {
  TemplateNode,
  RenderScope,
} from '@/modules/template/contracts/definition'
import { TemplateResolutionError } from '@/modules/template/domain/definition-schema'
import { useTemplateImageStore } from '@/modules/template/store/images'
import { workspaceQueryClient } from '@/lib/data/query-client'
import { resumeTemplateSource } from '@/modules/template/adapters/source'
import { useResolvedResumeTemplate } from '@/modules/template/flows/preview/use-resolved-resume-template'
import { useTemplateResumeData } from '../context/resume-data-context'
import { getTemplateProjection } from '../template-projection'
import { TemplateRegionContext } from '../template-region-context'
import * as rendererModule from '../declarative-renderer/renderer'
import { TemplateRuntimeProviders } from '../TemplateRuntimeProviders'
import { ResumeTemplateRuntime } from '../ResumeTemplateRuntime'
import { createTemplateRenderer } from '../declarative-renderer/renderer'

import { sample, asset, image, definition, referenceDate } from './fixture'

function renderer(required = true, url?: string) {
  const content = getTemplateProjection(sample(), referenceDate).content

  const renderNodes = createTemplateRenderer({
    definition: {
      ...definition,
      assets: [{ ...asset, required }],
      styles: {
        rotation: {
          width: 60,
          height: 30,
          rotate: 30,
          backgroundColor: '#112233',
        },
      },
    },
    environment: createTemplateStyleEnvironment(
      definition,
      DEFAULT_RESUME_APPEARANCE,
    ),
    content,
    assetUrls: url ? new Map([[asset.id, url]]) : undefined,
  })

  return { renderNodes, content }
}

afterEach(() => {
  useTemplateImageStore.setState(useTemplateImageStore.getInitialState(), true)
  workspaceQueryClient.clear()
  vi.restoreAllMocks()
})

it('模板运行时复用同一日期投影，将富文本样式和评论锚点保留到正文', () => {
  const data = sample()

  expect(getTemplateProjection(data, referenceDate)).toBe(
    getTemplateProjection(data, referenceDate),
  )

  expect(getTemplateProjection(data, referenceDate)).not.toBe(
    getTemplateProjection(data, '2026-02-01'),
  )

  const { container } = render(
    <ResumeTemplateRuntime
      definition={definition}
      data={data}
      appearance={DEFAULT_RESUME_APPEARANCE}
      projectionReferenceDate={referenceDate}
    />,
  )

  expect(
    container.querySelector('[data-resume-runtime-ready]'),
  ).toHaveAttribute('data-resume-runtime-ready', 'true')

  expect(screen.getByText('测试姓名')).toBeInTheDocument()
  expect(screen.getByText('第二段')).toHaveProperty('tagName', 'STRONG')

  const paragraphs = container.querySelectorAll('p[data-comment-block-ordinal]')

  expect(
    [...paragraphs].map((p) => p.getAttribute('data-comment-block-ordinal')),
  ).toEqual(['0', '1'])

  expect(paragraphs[0]).toHaveStyle({ color: 'rgb(17, 85, 119)' })
})

it('双栏测量和两张纸只展开一次完整模板，按区域显示对应内容', () => {
  const create = vi.spyOn(rendererModule, 'createTemplateRenderer')
  const split = structuredClone(definition)

  split.page.regions = [
    { id: 'name', width: 30, sections: [], document: [definition.document[0]] },
    {
      id: 'main',
      width: 70,
      sections: 'remaining',
      document: [definition.document[1]],
    },
  ]

  const content = (
    <ResumeTemplateRuntime
      definition={split}
      data={sample()}
      appearance={DEFAULT_RESUME_APPEARANCE}
      projectionReferenceDate={referenceDate}
    />
  )

  const { container } = render(
    <>
      {['measure', 'page1', 'page2'].map((page) =>
        split.page.regions.map(({ id }) => (
          <TemplateRegionContext key={page + id} value={id}>
            {content}
          </TemplateRegionContext>
        )),
      )}
    </>,
  )

  expect(create).toHaveBeenCalledOnce()
  expect(container.querySelectorAll('[data-template-region]')).toHaveLength(6)

  expect(
    container.querySelector('[data-template-region=name]'),
  ).toHaveTextContent('测试姓名')

  expect(
    container.querySelector('[data-template-region=main]'),
  ).not.toHaveTextContent('测试姓名')

  expect(
    container.querySelector('[data-template-region=main]'),
  ).toHaveTextContent('第二段')

  create.mockRestore()
})

it('模板数据上下文按快照隐藏标志提供可见性，过滤隐藏条目', () => {
  const data = sample()

  const { result } = renderHook(useTemplateResumeData, {
    wrapper: ({ children }) => (
      <TemplateRuntimeProviders
        data={data}
        appearance={DEFAULT_RESUME_APPEARANCE}
        projectionReferenceDate={referenceDate}
      >
        {children}
      </TemplateRuntimeProviders>
    ),
  })

  expect(result.current.getVisibility('self_evaluation')).toBe(true)
  expect(result.current).toBe(data)
})

it('校验过的本地素材与个人照片保留独立尺寸，缺失或外部素材按必需性处理', () => {
  expect(() => renderer().renderNodes([image], {})).toThrow(/尚未就绪/)

  expect(
    renderer(false).renderNodes([image, { id: 'photo', type: 'photo' }], {}),
  ).toEqual([null, null])

  expect(() =>
    renderer(true, 'https://example.invalid/image.png').renderNodes(
      [image],
      {},
    ),
  ).toThrow(/本地资源/)

  const { renderNodes } = renderer(true, 'blob:verified')

  render(
    <>
      {renderNodes([image, { type: 'photo', id: 'picture' }], {
        profile: {
          fields: [],
          meta: [],
          contact: [],
          jobIntent: [],
          photo: { dataUrl: 'blob:photo', width: 100, height: 150 },
        },
      })}
    </>,
  )

  expect(screen.getByRole('img', { name: '装饰图' })).toHaveAttribute(
    'src',
    'blob:verified',
  )

  expect(screen.getByRole('img', { name: '个人照片' })).toHaveAttribute(
    'height',
    '150',
  )
})

it('图层按顺序绘制，旋转后独立占位，技能进度使用映射比例', () => {
  const { renderNodes } = renderer()

  const scope: RenderScope = {
    item: {
      field: {
        sectionKey: 'skill_specialty',
        entryId: 'entry',
        fieldKey: 'label',
        nodeKey: 'skill',
        label: '技能',
        text: '数据分析',
      },
      proficiencyLevel: '熟练',
      displayType: 'percentage',
    },
  }

  const shape: TemplateNode = {
    type: 'shape',
    id: 'art',
    style: 'rotation',
    viewBox: [0, 0, 60, 30],
    shapes: [
      {
        kind: 'rect',
        x: 0,
        y: 0,
        width: 60,
        height: 30,
        fill: { token: 'primary' },
      },
      { kind: 'circle', cx: 1, cy: 2, radius: 1, fill: '#ff0000' },
      { kind: 'path', d: 'M0 0 L60 30', stroke: '#000000' },
    ],
  }

  const meter: TemplateNode = {
    type: 'meter',
    id: 'skill',
    track: '#eee',
    fill: '#111',
    binding: 'item.percentage',
  }

  const { container } = render(<>{renderNodes([shape, meter], scope)}</>)

  expect(container.querySelector('[data-template-rotated]')).toHaveAttribute(
    'data-pagination-atomic',
    'true',
  )

  const svg = container.querySelector('svg[viewBox]')!

  expect([...svg.children].map((node) => node.tagName)).toEqual([
    'rect',
    'circle',
    'path',
  ])

  expect(svg.firstElementChild).toHaveAttribute('fill', '#222222')

  expect(
    container.querySelector('[data-layout-node=skill] rect:last-child'),
  ).toHaveAttribute('width', '80%')
})

it('同一字段不能出现多个主投影，过多图层中止展开', () => {
  const { renderNodes, content } = renderer()
  const name = definition.document[0]

  expect(() => renderNodes([name, name], { profile: content.profile })).toThrow(
    /多个主评论投影/,
  )

  const art: TemplateNode = {
    type: 'shape',
    id: 'art',
    viewBox: [0, 0, 1, 1],
    shapes: Array(64).fill({ kind: 'circle', cx: 0, cy: 0, radius: 1 }),
  }

  expect(() => renderNodes(Array(500).fill(art), {})).toThrow(/渲染预算/)
})

it('必需图片失败阻止就绪，重试只重读素材；可选图片失败不阻止展示，卸载释放引用', async () => {
  const load = vi.fn()
  const release = vi.fn()
  const retain = vi.fn(() => release)

  useTemplateImageStore.setState({ load, retain, images: {} })

  const optional = {
    ...asset,
    id: 'logo',
    sha256: 'b'.repeat(64),
    required: false,
  }

  const withImages = {
    ...definition,
    assets: [asset, optional],
    document: [
      ...definition.document,
      image,
      { ...image, id: 'logoImage', asset: 'logo' },
    ],
  }

  const { result, unmount } = renderHook(() =>
    useResolvedResumeTemplate({ definition: withImages }),
  )

  expect(result.current.resource.status).toBe('loading')
  expect(retain).toHaveBeenCalledWith(asset.sha256, 60000)

  const failure = {
    status: 'error',
    error: new TemplateResolutionError('LOAD_FAILED', '图像失败'),
  } as const

  act(() =>
    useTemplateImageStore.setState({
      images: { [asset.sha256]: failure, [optional.sha256]: failure },
    }),
  )

  expect(result.current.resource.status).toBe('error')

  await act(async () => {
    await result.current.retry?.()
  })

  expect(load).toHaveBeenCalledWith(
    expect.objectContaining({ hash: asset.sha256 }),
    true,
  )

  act(() =>
    useTemplateImageStore.setState({
      images: {
        [asset.sha256]: { status: 'ready', url: 'blob:verified' },
        [optional.sha256]: failure,
      },
    }),
  )

  expect(result.current.resource.status).toBe('ready')
  expect(result.current.assetUrls.get('stamp')).toBe('blob:verified')
  unmount()
  expect(release).toHaveBeenCalledTimes(2)
})

it('暂停时不读取模板，启用后引用指定版本，读取失败可以重试', async () => {
  const loadDefinition = vi
    .spyOn(resumeTemplateSource, 'getTemplateVersion')
    .mockRejectedValueOnce(Error('网络中断'))
    .mockResolvedValue(definition)

  const binding = {
    source: 'official',
    templateId: 'default',
    templateVersion: 3,
  }

  const { result, rerender, unmount } = renderHook(
    (enabled: boolean) => useResolvedResumeTemplate({ binding, enabled }),
    { initialProps: false },
  )

  expect(loadDefinition).not.toHaveBeenCalled()
  rerender(true)

  expect(loadDefinition).toHaveBeenCalledWith({
    templateId: 'default',
    templateVersion: 3,
  })

  await vi.waitFor(() => expect(result.current.resource.status).toBe('error'))

  await act(async () => {
    await result.current.retry?.()
  })

  expect(loadDefinition).toHaveBeenCalledTimes(2)

  unmount()
})
