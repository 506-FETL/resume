// @vitest-environment node
import { expect, test, vi } from 'vitest'
import { createCitationLinks } from '@/modules/assistant/contracts/citation'
import { ExperienceFileTurn } from '../../reading/experience-file-input'
import { createCitationEvidenceRetainer } from '../retain-citation-evidence'
import { source, message } from '../../__SPEC__/messages'

const links = createCitationLinks('https://app.invalid/assistant')
const target = { page: 2, sheet: '表 & 图' }
const evidence = { ...source, ...target, file: true as const }

test('无浏览器时也能生成指向特定版本和页码的链接，只保留授权目录中的同源出处', async () => {
  const files = new ExperienceFileTurn('thread', 'question', {
    citationUrl: links.href,
    readVersion: async () => ({ fileName: 'work.xlsx' }),
    render: vi.fn().mockResolvedValue({ dataUrl: 'data:', label: '第二页' }),
  })

  await files.select(source, target)
  files.confirmDelivery()

  const url = files.citationUrl(source, target)

  expect(links.parse(url)).toEqual({
    sourceId: source.sourceId,
    versionId: source.versionId,
    ...target,
  })

  const retain = createCitationEvidenceRetainer(
    [message('old', files.evidence())],
    [source],
    links.parse,
  )

  const text = { type: 'text' as const, text: '[来源](' + url + ')' }

  expect(retain([text])).toEqual([
    text,
    { type: 'citation-evidence', sources: [evidence] },
  ])

  for (const href of [
    url.replace('app.invalid', 'other.invalid'),
    url.replace('page=2', 'page=3'),
    url.replace('experience', 'other'),
  ]) {
    expect(retain([{ ...text, text: href }])).toHaveLength(1)
  }

  expect(
    createCitationEvidenceRetainer(
      [message('old', files.evidence())],
      [],
      links.parse,
    )([text]),
  ).toEqual([text])
})

test('区分无效出处、普通链接与来自其他站点的引用', () => {
  expect(links.parse('/experience?sourceId=bad')).toBeNull()
  expect(links.parse('/experience')).toBeUndefined()
  expect(links.parse('https://[')).toBeUndefined()

  expect(
    links.parse('https://other.invalid/experience?sourceId=bad'),
  ).toBeUndefined()

  const block = {
    sourceId: source.sourceId,
    versionId: source.versionId,
    blockId: 'p1',
    quote: '节选',
  }

  expect(links.parse(links.href(block))).toEqual(block)
})
