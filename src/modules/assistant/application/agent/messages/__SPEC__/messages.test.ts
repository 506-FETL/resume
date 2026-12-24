// @vitest-environment jsdom
import { expect, test } from 'vitest'
import { createCitationLinks } from '@/modules/assistant/contracts/citation'
import {
  collectCitationEvidence,
  collectPreviousCitationEvidence,
  citationLabel,
  resolveCitationEvidence,
} from '../../evidence/citation-evidence'
import { createCitationEvidenceRetainer } from '../../evidence/retain-citation-evidence'
import { toModelMessages } from '../to-model-messages'
import { getToolName, isToolUIPart } from 'ai'
import { getToolResultState } from '../to-message-parts'
import { toMessageParts } from '@/modules/assistant/adapters/message-parts'
import { block, call, message, relation, source } from '../../__SPEC__/messages'

const ref = { ...source, blockId: block.id }
const file = { ...source, file: true as const, sheet: '经历', page: 2 }
const read = call('read_experience_source', { ...source, blocks: [block] })

const search = call('search_experience_sources', {
  matches: [{ ...source, block, context: [{ ...block, id: 'next' }] }],
  fileCandidates: [source],
})

test('只从成功且结构有效的阅读、检索和文件记录提取可回查的证据', () => {
  const evidence = collectCitationEvidence([
    read,
    search,
    { ...read, state: 'cancelled' },
    { ...read, result: { blocks: [] } },
    { type: 'citation-evidence', sources: [file] },
  ])

  expect(evidence.map(citationLabel)).toEqual([
    '项目经历 · 第 2 页 · 第 3 段',
    '项目经历 · 第 2 页 · 第 3 段',
    '项目经历 · 第 2 页 · 段落 next',
    '项目经历 · 经历 · 第 2 页',
  ])

  expect(resolveCitationEvidence(evidence, ref, '“组件”「维护」')).toEqual({
    ...source,
    block,
  })

  expect(
    resolveCitationEvidence(evidence, { ...ref, quote: '未出现' }, ''),
  ).toBeUndefined()

  expect(resolveCitationEvidence(evidence, ref, '“新增”')).toBeUndefined()

  expect(
    resolveCitationEvidence(evidence, { ...ref, page: 2 }, ''),
  ).toBeUndefined()

  expect(resolveCitationEvidence(evidence, file, '')).toEqual(file)

  expect(
    resolveCitationEvidence(evidence, { ...file, quote: '引用' }, ''),
  ).toBeUndefined()
})

test('历史证据受当前账号、会话、消息边界和最近一次用户选材限制', () => {
  const history = [
    message('1', [{ type: 'source-scope', sources: [relation] }], 'user'),
    message('2', [read]),
    { ...message('3', [search]), userId: 'different' },
    { ...message('4', [search]), conversationId: 'elsewhere' },
    message('5', [search]),
  ]

  const previous = (id: string) =>
    collectPreviousCitationEvidence(id, 'thread', history, 'owner')

  expect(previous('2')).toEqual([])
  expect(previous('5')).toEqual([{ ...source, block }])
  expect(previous('streaming')).toHaveLength(3)

  history.push(
    message(
      '6',
      [
        {
          type: 'source-scope',
          sources: [{ ...relation, versionId: 'changed' }],
        },
      ],
      'user',
    ),
  )

  expect(previous('streaming')).toEqual([])
})

test('保留当前回复中实际引用的同源历史证据并去重', () => {
  const url = new URL(
    '/experience?' + new URLSearchParams(ref),
    location.origin,
  )

  const retain = createCitationEvidenceRetainer(
    [message('1', [read])],
    [source],
    createCitationLinks(location.href).parse,
  )

  const text = { type: 'text' as const, text: '[来源](' + url + ') ' + url }

  expect(retain([text, text])).toEqual([
    text,
    text,
    { type: 'citation-evidence', sources: [{ ...source, block }] },
  ])

  expect(
    retain([
      {
        type: 'text',
        text: url.href.replace(location.origin, 'https://other.invalid'),
      },
    ]),
  ).toHaveLength(1)

  expect(
    retain([{ type: 'citation-evidence', sources: [file, file] }]),
  ).toEqual([{ type: 'citation-evidence', sources: [file] }])
})

test('多轮工具调用保持输入和结果的先后关系，省略重复正文和照片', () => {
  const output = toModelMessages([
    message('q', [{ type: 'text', text: '继续' }], 'user'),
    message('a', [
      call(
        'get_resume_detail',
        { name: '示例', photo: { dataUrl: '私有照片' } },
        1,
      ),
      call('get_resume_detail', { name: '示例' }, 2),
      { type: 'reasoning', text: '推理' },
      { type: 'text', text: '结论' },
    ]),
  ])

  expect(output.map((m) => m.role)).toEqual([
    'system',
    'user',
    'assistant',
    'tool',
    'assistant',
    'tool',
    'assistant',
  ])

  expect(JSON.stringify(output[3])).toContain('后续调用 call-2')
  expect(JSON.stringify(output[5])).toContain('示例')
  expect(JSON.stringify(output)).not.toContain('私有照片')
})

test('撤销、取消、未完成分开标记，旧目标的附件和导入材料不进入新的上下文', () => {
  const output = toModelMessages(
    [
      message(
        'q',
        [
          { type: 'source-scope', sources: [relation] },
          { type: 'text', text: '检查' },
        ],
        'user',
      ),
      message('a', [
        search,
        read,
        { type: 'text', text: '旧回答' },
        call('read_resume_preparation', { resumeId: 'prior', data: '旧资料' }),
        { ...call('edit', { data: '旧写入' }), undone: true },
        { ...call('cancel', undefined), state: 'cancelled' },
        call('unfinished', undefined),
      ]),
    ],
    { instructions: '测试指令', data: '背景' },
    '历史摘要',
    [],
    'new',
  )

  const serialized = JSON.stringify(output)

  expect(output[0].content).toContain('测试指令')
  expect(output[1].content).toContain('历史摘要')

  for (const value of ['旧资料', '旧写入', '旧回答', '组件维护'])
    expect(serialized).not.toContain(value)

  for (const value of ['unavailable', 'undone', 'cancelled', '未完成'])
    expect(serialized).toContain(value)
})

test('流式工具消息区分等待确认、输出错误和成功结果，保留所在步骤', () => {
  const base = { type: 'tool-edit' as const, input: { name: 'a' } }

  const parts = toMessageParts(
    { getToolName, isToolUIPart },
    {
      id: 'a',
      role: 'assistant',
      parts: [
        { type: 'step-start' },
        { type: 'data-tool-start', data: { toolCallId: 'x' } },
        { ...base, toolCallId: 'x', state: 'input-available' },
        { type: 'step-start' },
        { ...base, toolCallId: 'y', state: 'output-error', errorText: '失败' },
        {
          ...base,
          toolCallId: 'z',
          state: 'output-available',
          output: { ok: true },
        },
        { type: 'text', text: '结束' },
      ],
    },
  )

  expect(parts).toMatchObject([
    { state: 'awaiting-confirm', step: 0 },
    { state: 'error', step: 1, result: { error: '失败' } },
    { state: 'result', step: 1, result: { ok: true } },
    { text: '结束' },
  ])

  expect(getToolResultState({ cancelled: true })).toBe('cancelled')
  expect(getToolResultState({ error: '无权限' })).toBe('error')
})
