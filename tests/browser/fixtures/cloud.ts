import { isDeepStrictEqual } from 'node:util'
import type { Page } from '@playwright/test'
import { next as Automerge } from '@automerge/automerge'
import type { AutomergeResumeDocument } from '@/modules/resume/adapters/automerge/document/schema'
import { ownerId } from '../../support/playwright/auth'

export const resumeId = '00000000-0000-4000-8000-000000000002'

interface SaveRequest {
  p_document: {
    document_data: string
    heads: string[]
    document_version: number
  }
  p_config: Partial<
    Pick<AutomergeResumeDocument, 'self_evaluation' | 'work_experience'>
  >
  p_resume_id: string
  p_user_id: string
  p_expected_heads: string[] | null
  p_expected_updated_at?: string | null
}

export function decode({ p_document }: SaveRequest) {
  return Automerge.load<AutomergeResumeDocument>(
    Uint8Array.from(Buffer.from(p_document.document_data, 'base64')),
  )
}

// 只接管传输层，初始化、序列化、快照导入和重试均由正式代码执行。
export async function serveCloudResume(page: Page) {
  const { templateBinding, ...fields } = await page.evaluate(() =>
    window.assistant.snapshot('原文'),
  )

  const config = { ...fields, template_binding: templateBinding }

  const summary = {
    resume_id: resumeId,
    display_name: '测试简历',
    description: null,
    type: 'default',
    updated_at: '2026-12-01T00:00:00.000Z',
  }

  const calls: SaveRequest[] = []

  const cloud = {
    calls,
    config,
    summary,
    document: null as SaveRequest['p_document'] | null,
    response: 'success' as
      | 'success'
      | 'error'
      | 'incomplete'
      | 'wrong-id'
      | 'lost',
  }

  await page.route('https://p0.invalid/rest/v1/resume_config?*', (route) => {
    if (route.request().method() !== 'GET')
      throw new Error('表单绕过了保存事务')

    const search = new URL(route.request().url()).searchParams
    const select = search.get('select')!.split(',')

    const row = Object.entries({ ...config, ...summary }).filter(([key]) =>
      select.includes(key),
    )

    return route.fulfill({ json: [Object.fromEntries(row)] })
  })

  await page.route(
    'https://p0.invalid/rest/v1/rpc/get_automerge_snapshot?*',
    (route) =>
      route.fulfill({
        json: cloud.document
          ? [{ document_data: cloud.document.document_data }]
          : [],
      }),
  )

  await page.route(
    'https://p0.invalid/rest/v1/rpc/save_resume_document',
    (route) => {
      const call: SaveRequest = route.request().postDataJSON()

      calls.push(call)

      if (Object.keys(call.p_config).length) {
        const repeated =
          isDeepStrictEqual(cloud.document?.heads, call.p_document.heads) &&
          Object.entries(call.p_config).every(([key, value]) =>
            isDeepStrictEqual(Reflect.get(config, key), value),
          )

        if (repeated) return route.fulfill({ json: summary })
        if (
          cloud.response === 'error' ||
          (call.p_expected_updated_at !== undefined &&
            call.p_expected_updated_at !== summary.updated_at) ||
          !isDeepStrictEqual(cloud.document?.heads, call.p_expected_heads)
        )
          return route.fulfill({
            status: 409,
            json: { code: '40001', message: '版本冲突' },
          })
        if (cloud.response === 'incomplete')
          return route.fulfill({ json: { resume_id: resumeId } })
        if (cloud.response === 'wrong-id')
          return route.fulfill({ json: { ...summary, resume_id: ownerId } })

        Object.assign(config, call.p_config)

        summary.updated_at = new Date(
          Date.parse(summary.updated_at) + 1000,
        ).toISOString()
      }

      cloud.document = call.p_document

      if (cloud.response === 'lost' && Object.keys(call.p_config).length)
        return route.fulfill({ json: { resume_id: resumeId } })

      return route.fulfill({ json: summary })
    },
  )

  return cloud
}
