import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'

const hashOf = (bytes) => createHash('sha256').update(bytes).digest('hex')

// 下架模板仍可能被简历、分享和投递引用。只补已发布版本缺少的装饰图，不覆盖已有文件。
export async function syncTemplateAssets({ query, upload, api }) {
  const assets = await query(`
    select distinct a.content_hash as hash,a.mime_type as mime,a.byte_size as size,
      exists (
        select 1 from storage.objects o where o.bucket_id='resume-template-previews'
          and o.name=a.content_hash and (to_jsonb(o)->>'archived_at') is null
          and (to_jsonb(o)->>'is_delete_marker') is distinct from 'true'
      ) as uploaded
    from public.official_resume_template_versions v
    cross join lateral jsonb_array_elements(v.content::jsonb->'assets') ref
    join public.official_resume_assets a on a.content_hash=ref->>'sha256'
    where v.published_at is not null and a.published_at is not null
      and v.content::jsonb->>'schemaVersion'='3'
  `)

  for (const { hash, mime, size, uploaded } of assets) {
    assert(/^[0-9a-f]{64}$/.test(hash), '模板装饰图哈希无效')

    const path = 'resume-template-previews/' + hash

    if (!uploaded) {
      const [asset] =
        await query(`select content_base64 from public.official_resume_assets
      where content_hash='${hash}' and published_at is not null`)

      const bytes = Buffer.from(asset.content_base64, 'base64')

      assert(
        bytes.length === size && hashOf(bytes) === hash,
        '模板装饰图原图校验失败',
      )

      await upload(path, mime, bytes)
    }

    const result = await fetch(api + '/storage/v1/object/public/' + path, {
      signal: AbortSignal.timeout(30000),
      redirect: 'error',
    })

    assert(
      result.ok &&
        result.headers.get('content-type')?.split(';')[0] === mime &&
        hashOf(Buffer.from(await result.arrayBuffer())) === hash,
      '模板装饰图公开地址回读失败',
    )
  }
}
