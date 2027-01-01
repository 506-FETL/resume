import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import type { Client } from 'pg'
import { hashBytes, releases } from '../../scripts/self-host/releases.ts'

export async function checkTemplatePromotion(
  client: Client,
  apply: (files: string[]) => Promise<void>,
) {
  await client.query('begin')

  try {
    await client.query(`
   create schema storage;
   create table storage.objects(bucket_id text,name text,metadata jsonb,archived_at timestamptz,is_delete_marker boolean);
   create table storage.buckets(id text,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
  `)

    await apply([
      '20261022123805_official_resume_template_resources',
      '20261022142621_declarative_resume_templates',
      '20261022164611_page_region_resume_templates',
      '20261024050548_official_template_preview_cdn',
      '20261126065557_official_template_card_summaries',
      '20261224000100_template_preview_storage',
    ])

    const { definition, metadata, asset, bytes } = releases[0]
    const content = JSON.stringify(definition)

    const current = async () =>
      (
        await client.query(
          "select * from public.official_resume_template_catalog where template_id='default'",
        )
      ).rows[0]

    const previous = await current()

    const publish = await readFile(
      new URL('../../scripts/templates/publish-catalog.sql', import.meta.url),
      'utf8',
    )

    const data = {
      versions: [
        {
          template_id: 'default',
          version: definition.version,
          content,
          content_hash: hashBytes(content),
        },
      ],
      assets: [
        {
          content_hash: asset.hash,
          mime_type: asset.mimeType,
          byte_size: bytes.length,
          width: asset.width,
          height: asset.height,
          content_base64: bytes.toString('base64'),
        },
      ],
      examples: [],
      cards: [],
      catalog: [
        {
          template_id: 'default',
          sort_order: 0,
          current_version: definition.version,
          metadata,
          previous,
        },
      ],
    }

    const command = () =>
      publish.replace(
        '__BUNDLE__',
        Buffer.from(JSON.stringify(data)).toString('base64'),
      )

    await client.query(
      "insert into storage.objects values ('resume-template-previews',$1,$2,null,false)",
      [asset.hash, { mimetype: asset.mimeType, size: asset.byteLength }],
    )

    const order = previous.sort_order

    previous.sort_order = order + 1
    await client.query('savepoint competing')
    await assert.rejects(client.query(command()), /catalog conflict/)
    await client.query('rollback to competing')
    assert.equal((await current()).sort_order, order)

    assert.equal(
      (await client.query('select * from public.official_resume_assets'))
        .rowCount,
      0,
    )

    previous.sort_order = order
    await client.query(command())
    assert.equal((await current()).current_version, definition.version)

    assert.equal(
      (
        await client.query(
          "select version from public.official_resume_template_versions where template_id='default'",
        )
      ).rowCount,
      2,
    )

    data.versions[0].content += ' '
    data.versions[0].content_hash = hashBytes(data.versions[0].content)
    await assert.rejects(client.query(command()), /version conflict/)
  } finally {
    await client.query('rollback')
  }
}
