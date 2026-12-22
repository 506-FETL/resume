import { afterEach, expect, test, vi } from 'vitest'
import { warmPreviewFont } from '@/features/resume-preview/preview-font'

const load = vi.fn(async () => [{}])

afterEach(() => {
  vi.unstubAllGlobals()
  load.mockClear()
})

const source = {
  basics: { name: '小林' },
  job_intent: { jobIntent: '设计师' },
  edu_background: { items: [{ hidden: false, schoolName: '示例大学' }] },
  self_evaluation: { content: '<p>前端开发</p>' },
}

async function warm(row: Record<string, unknown>) {
  vi.stubGlobal('document', { fonts: { load } })
  await warmPreviewFont({ ...source, ...row }, new AbortController().signal)
}

test('只为保留且可见的栏目准备字形，移除的内容仍可能保存在快照里', async () => {
  await warm({
    order: ['basics', 'job_intent', 'edu_background'],
    visibility: { job_intent: true },
  })

  expect(load).toHaveBeenCalledExactlyOnceWith(
    expect.any(String),
    '小林示例大学',
  )
})

test('没有可用的预热文字时不请求字体', async () => {
  await warm({ order: ['work_experience'] })
  await warm({ font: { fontFamily: 'tinos' } })
  expect(load).not.toHaveBeenCalled()
})

test('未指定栏目顺序的简历沿用默认栏目，忽略隐藏条目', async () => {
  await warm({
    edu_background: { items: [{ hidden: true, schoolName: '大学' }] },
  })

  expect(load).toHaveBeenCalledExactlyOnceWith(
    expect.any(String),
    '小林设计师前端开发',
  )
})
