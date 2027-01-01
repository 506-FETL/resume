import assert from 'node:assert/strict'
import { request } from '../deployment/verify-http.mjs'

export const preview = 'https://rdjizrumpxbarrsupzry.supabase.co'

export async function readCatalog(api, apikey, ids) {
  assert(/^sb_publishable_[\w-]+$/.test(apikey), '缺少模板项目公开密钥')

  const headers = { apikey, prefer: 'count=exact' }

  async function rows(table, select, order, filter) {
    const url = new URL('/rest/v1/' + table, api)

    url.search = new URLSearchParams({ select, order, limit: '100' })

    if (filter)
      url.searchParams.set('template_id', 'in.(' + filter.join(',') + ')')

    const data = []

    for (;;) {
      url.searchParams.set('offset', String(data.length))

      const response = await request(url, { headers }, [200, 206])
      const page = await response.json()
      const range = response.headers.get('content-range')?.match(/\/(\d+)$/)

      assert(range && Array.isArray(page), '模板查询格式异常')
      data.push(...page)

      if (data.length === Number(range[1])) return data

      assert(page.length && data.length < Number(range[1]), '模板分页异常')
    }
  }

  // 批量初始化读全目录，日常按清单变更的 ID 读取。
  const filter = ids?.length && ids.length <= 30 ? ids : undefined

  const [catalog, versions, examples, cards] = await Promise.all([
    rows(
      'official_resume_template_catalog',
      'template_id,current_version,listed,metadata,sort_order',
      'template_id',
      filter,
    ),
    rows(
      'official_resume_template_versions',
      'template_id,version,content,content_hash',
      'template_id,version',
      filter,
    ),
    rows(
      'official_resume_example_versions',
      'example_id,version,content,content_hash',
      'example_id,version',
    ),
    rows(
      'official_template_card_previews',
      'source_hash,card_hash,byte_size,width,height',
      'source_hash',
    ),
  ])

  return { catalog, versions, examples, cards }
}

export async function readImage(api, hash, mime, uploaded = false) {
  const url = new URL(
    '/storage/v1/object/public/resume-template-previews/' + hash,
    api,
  )

  // 上传前检查过缺图，回读时避开 CDN 的旧 404。
  if (uploaded) url.searchParams.set('verify', Date.now())

  const response = await request(url, {}, [200, 400, 404])

  if (response.status === 404) return null
  if (response.status === 400) {
    const problem = await response.json()

    assert(
      String(problem.statusCode) === '404' && problem.error === 'not_found',
      '图片读取失败',
    )

    return null
  }

  assert(
    response.headers.get('content-type')?.split(';')[0] === mime,
    '图片类型不一致',
  )

  return Buffer.from(await response.arrayBuffer())
}
