// @vitest-environment jsdom
import { act, render, renderHook, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { DEFAULT_RESUME_APPEARANCE } from '@/modules/resume/contracts/schema/config/appearance'
import { createTemplateStyleEnvironment } from '@/modules/template/domain/declarative/styles/styles'
import type {
  TemplateNode,
  RenderScope,
} from '@/modules/template/contracts/definition'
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

function renderer(sha256 = asset.sha256) {
  const content = getTemplateProjection(sample(), referenceDate).content

  const renderNodes = createTemplateRenderer({
    definition: {
      ...definition,
      assets: [{ ...asset, sha256 }],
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
  })

  return { renderNodes, content }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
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

  const root = container.querySelector<HTMLElement>(
    '[data-resume-runtime-ready]',
  )

  expect(root).toHaveAttribute('data-resume-runtime-ready', 'true')

  expect(root?.style.fontSize).toBe(
    `${DEFAULT_RESUME_APPEARANCE.font.fontSize * 0.875}px`,
  )

  expect(root?.style.lineHeight).toBe(
    String(DEFAULT_RESUME_APPEARANCE.spacing.lineHeight),
  )

  expect(screen.getByText('测试姓名')).toBeInTheDocument()
  expect(screen.getByText('第二段')).toHaveProperty('tagName', 'STRONG')

  const paragraphs = container.querySelectorAll('p[data-comment-block-ordinal]')

  expect(
    [...paragraphs].map((p) => p.getAttribute('data-comment-block-ordinal')),
  ).toEqual(['0', '1'])

  expect(paragraphs[0]).toHaveStyle({ color: 'rgb(17, 85, 119)' })
})

it('快照里的照片无效时只略过照片，保留个人信息与正文', () => {
  const data = sample()

  data.basics.photo = {
    dataUrl: 'https://example.invalid/photo',
    width: 8,
    height: 8,
  }

  const { content } = getTemplateProjection(data, referenceDate)

  expect(content.profile?.photo).toBeNull()
  expect(content.profile?.name?.text).toBe('测试姓名')
  expect(content.sections.length).toBeGreaterThan(0)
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
        definition={definition}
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

const imageUrl =
  'https://template.test/storage/v1/object/public/resume-template-previews/' +
  asset.sha256

it('官方素材与个人照片保留独立尺寸，不接受模板提供的外部地址', () => {
  vi.stubEnv('VITE_SUPABASE_URL', 'https://template.test')

  expect(() =>
    renderer('https://example.invalid/image.png').renderNodes([image], {}),
  ).toThrow()

  const { renderNodes } = renderer()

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
    imageUrl,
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

it('同一字段不能出现多个主投影', () => {
  const { renderNodes, content } = renderer()
  const name = definition.document[0]

  expect(() => renderNodes([name, name], { profile: content.profile })).toThrow(
    /多个主评论投影/,
  )
})

it('必需图片失败阻止就绪，重试复用定义，可选图片失败仍可展示', async () => {
  vi.stubEnv('VITE_SUPABASE_URL', 'https://template.test')

  let failed = true

  vi.stubGlobal(
    'Image',
    class {
      src = ''
      async decode() {
        if (failed || this.src !== imageUrl) throw new Error('读取失败')
      }
    },
  )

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

  const { result } = renderHook(() =>
    useResolvedResumeTemplate({ definition: withImages }),
  )

  expect(result.current.resource.status).toBe('loading')
  await vi.waitFor(() => expect(result.current.resource.status).toBe('error'))
  failed = false

  await act(async () => {
    await result.current.retry?.()
  })

  await vi.waitFor(() => expect(result.current.resource.status).toBe('ready'))

  const { resource } = result.current

  if (resource.status !== 'ready') throw Error('模板未就绪')

  expect(withImages.assets).toEqual([asset, optional])

  const { container } = render(
    <ResumeTemplateRuntime
      definition={resource.data}
      data={sample()}
      appearance={DEFAULT_RESUME_APPEARANCE}
      projectionReferenceDate={referenceDate}
    />,
  )

  const images = container.querySelectorAll('[data-resume-decoration]')

  expect(images).toHaveLength(1)
  expect(images[0]).toHaveAttribute('src', imageUrl)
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
