import { spawnSync } from 'node:child_process'
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs'
import { Client } from 'pg'
import { syncTemplateAssets } from '../templates/sync-template-assets.mjs'
import { hashBytes, releases } from './releases.ts'

const workspace = '.cache/self-host'
const assetsOnly = process.argv[2] === '--assets-only'
const external = assetsOnly || process.argv[2] === '--external'

function requireValue(value, message) {
  if (!value) throw new Error(message)

  return value
}

function cli(...args) {
  const result = spawnSync('supabase', args, {
    cwd: workspace,
    encoding: 'utf8',
    timeout: 1200000,
  })

  requireValue(
    result.status === 0,
    `本机 Supabase ${args[0]} 未完成。请检查 Docker、CLI 和端口，在 ${workspace} 中查看状态。`,
  )

  return result.stdout
}

function localProject() {
  // 与开发者链接的项目、函数密钥和环境变量分开，永远不做 db reset。
  mkdirSync(workspace + '/supabase', { recursive: true })

  writeFileSync(
    workspace + '/supabase/config.toml',
    `project_id = "gresume-self-host"
[db]
major_version = 17
[db.seed]
enabled = false
[auth]
site_url = "http://127.0.0.1:5173"
additional_redirect_urls = ["http://localhost:5173/**"]
`,
  )

  cpSync('supabase/migrations', workspace + '/supabase/migrations', {
    recursive: true,
  })

  process.stdout.write('启动本机 Supabase 并应用迁移，首次运行需要下载镜像。\n')

  cli(
    'start',
    '-x',
    'studio,postgres-meta,edge-runtime,logflare,vector,imgproxy,mailpit',
  )

  cli('migration', 'up', '--local')

  const status = JSON.parse(cli('status', '-o', 'json'))

  requireValue(
    ['127.0.0.1', 'localhost'].includes(new URL(status.DB_URL).hostname),
    '需要本机数据库。',
  )

  return {
    api: status.API_URL,
    db: status.DB_URL,
    key: status.PUBLISHABLE_KEY || status.ANON_KEY,
    service: status.SERVICE_ROLE_KEY,
    site: 'http://127.0.0.1:5173',
  }
}

function targetProject() {
  const env = process.env

  return {
    api: env.SELF_HOST_API_URL,
    db: env.SELF_HOST_DB_URL,
    key: env.SELF_HOST_PUBLIC_KEY,
    service: env.SELF_HOST_SERVICE_KEY,
    site: env.SELF_HOST_SITE_URL,
  }
}

function origin(value) {
  const url = new URL(value)
  const local = ['127.0.0.1', 'localhost'].includes(url.hostname)

  requireValue(
    (local || external) &&
      (url.protocol === 'https:' || (local && url.protocol === 'http:')) &&
      !url.username &&
      !url.password &&
      url.href === url.origin + '/',
    '请使用 HTTPS 站点根地址或回环地址。',
  )

  return url.origin
}

// 只接受随迁移安装的原始目录。即便版本号相同，也不覆盖站点自行编辑的模板。
function originalMetadata(id) {
  const source = readFileSync(
    'supabase/migrations/20261022123805_official_resume_template_resources.sql',
    'utf8',
  )

  const line = source
    .split('\n')
    .find(
      (row) =>
        row.startsWith(
          'insert into public.official_resume_template_catalog ',
        ) && row.includes("values ('" + id + "', 1,"),
    )

  const metadata = line?.match(/true, '(.*)'::jsonb\);$/)?.[1]

  return JSON.parse(
    requireValue(metadata, '找不到初始模板目录。').replaceAll("''", "'"),
  )
}

async function initialize() {
  requireValue(
    process.argv.length === 2 || (external && process.argv.length === 3),
    '参数无效。空项目用 --external，已有项目只补装饰图用 --assets-only。',
  )

  const target = external ? targetProject() : localProject()

  requireValue(
    Object.values(target).every(Boolean),
    '缺少自托管连接参数，请查看 docs/self-hosting.md。',
  )

  const { key, service } = target

  requireValue(
    /^[\w.-]+$/.test(key) && key !== service && !key.startsWith('sb_secret_'),
    '请检查公开密钥。',
  )

  if (!key.startsWith('sb_publishable_')) {
    const payload = JSON.parse(
      Buffer.from(key.split('.')[1], 'base64url').toString(),
    )

    requireValue(
      payload.role === 'anon',
      '前端只允许 publishable 或 anon key。',
    )
  }

  const api = origin(target.api),
    site = origin(target.site)

  const env = [
    'VITE_SUPABASE_URL=' + api,
    'VITE_SUPABASE_PUBLISHABLE_KEY=' + key,
    'VITE_BASE_URL=' + site,
    'VITE_SUPABASE_FUNCTION_REGION=auto',
    'VITE_SELF_HOST=true',
    'SEO_SITE_URL=' + site + '/',
    'SEO_NOINDEX=true',
    '',
  ].join('\n')

  const existing = existsSync('.env.local')

  if (!assetsOnly && existing)
    requireValue(
      readFileSync('.env.local', 'utf8') === env,
      '已有 .env.local 与目标配置不同，未覆盖。请在独立检出目录运行。',
    )

  const client = new Client({
    connectionString: target.db,
    connectionTimeoutMillis: 15000,
  })

  const request = (path, options) =>
    fetch(api + path, {
      signal: AbortSignal.timeout(30000),
      redirect: 'error',
      ...options,
    })

  async function list(path) {
    const response = await request('/rest/v1/' + path, {
      headers: { apikey: key },
    })

    requireValue(response.ok, '匿名资源读取失败，请检查公开密钥及迁移。')

    return response.json()
  }

  async function upload(path, mime, bytes) {
    const uploaded = await request('/storage/v1/object/' + path, {
      method: 'POST',
      body: bytes,
      headers: {
        'Content-Type': mime,
        'Cache-Control': 'max-age=31536000',
        apikey: service,
        Authorization: 'Bearer ' + service,
        'x-upsert': 'false',
      },
    })

    requireValue(uploaded.ok, '模板图片上传失败，请检查 Storage 服务和密钥。')
  }

  const syncAssets = () =>
    syncTemplateAssets({
      api,
      query: async (sql) => (await client.query(sql)).rows,
      upload,
    })

  await client.connect()

  try {
    if (assetsOnly) {
      await syncAssets()
      process.stdout.write('已核对所有已发布版本的装饰图。\n')

      return
    }

    await client.query('begin')

    await client.query(
      'lock table public.official_resume_template_catalog in share row exclusive mode',
    )

    for (const { definition, metadata } of releases) {
      const result = await client.query(
        `select current_version,listed, metadata=$2::jsonb as identical,
 metadata=$3::jsonb as original from public.official_resume_template_catalog where template_id=$1`,
        [
          definition.templateId,
          metadata,
          originalMetadata(definition.templateId),
        ],
      )

      const row = result.rows[0]

      requireValue(
        row?.listed &&
          ((row.current_version === definition.version && row.identical) ||
            (row.current_version === 1 && row.original)),
        '目标已有其他模板配置，停止初始化。',
      )
    }

    await list('official_resume_template_catalog?select=template_id&limit=1')

    await syncAssets()

    for (const { definition, metadata, bytes, asset } of releases) {
      const { templateId, version } = definition
      const path = 'resume-template-previews/' + asset.hash
      const read = () => request('/storage/v1/object/public/' + path)
      let response = await read()

      if (!response.ok) {
        await upload(path, asset.mimeType, bytes)

        response = await read()
      }

      requireValue(
        response.ok &&
          response.headers.get('content-type') === asset.mimeType &&
          hashBytes(new Uint8Array(await response.arrayBuffer())) ===
            asset.hash,
        '模板预览校验失败。',
      )

      await client.query(
        `insert into public.official_resume_assets(content_hash,mime_type,byte_size,width,height,content_base64,published_at)
 values($1,$2,$3,$4,$5,$6,now()) on conflict do nothing`,
        [
          asset.hash,
          asset.mimeType,
          asset.byteLength,
          asset.width,
          asset.height,
          bytes.toString('base64'),
        ],
      )

      const content = JSON.stringify(definition)

      await client.query(
        `insert into public.official_resume_template_versions(template_id,version,content,content_hash,published_at)
 values($1,$2,$3,$4,now()) on conflict do nothing`,
        [templateId, version, content, hashBytes(content)],
      )

      const versionRow = await client.query(
        'select 1 from public.official_resume_template_versions where template_id=$1 and version=$2 and content_hash=$3 and published_at is not null',
        [templateId, version, hashBytes(content)],
      )

      requireValue(
        versionRow.rowCount === 1,
        '同版本模板定义已改变，停止初始化。',
      )

      await client.query(
        'update public.official_resume_template_catalog set current_version=$2, metadata=$3 where template_id=$1 and current_version=1',
        [templateId, version, metadata],
      )
    }

    await client.query('commit')
  } catch (error) {
    if (!assetsOnly) await client.query('rollback')

    throw error
  } finally {
    await client.end()
  }

  const cards = await list(
    'official_template_card_summaries?select=template_id,current_version',
  )

  for (const { definition, metadata } of releases) {
    const { templateId, version } = definition

    const versions = await list(
      'official_resume_template_versions?select=content&template_id=eq.' +
        templateId +
        '&version=eq.' +
        version,
    )

    const examples = await list(
      'official_resume_example_versions?select=content&version=eq.1&example_id=eq.' +
        metadata.defaultExample.exampleId,
    )

    requireValue(
      cards.some(
        (item) =>
          item.template_id === templateId && item.current_version === version,
      ) &&
        versions[0]?.content === JSON.stringify(definition) &&
        examples[0]?.content,
      '模板已经提交，匿名读取未通过，请核对 API 对应的项目后重试。',
    )
  }

  if (!existing) writeFileSync('.env.local', env, { flag: 'wx', mode: 0o600 })

  process.stdout.write(
    '两套模板已核实。运行 pnpm dev 后打开 ' + site + '/resume\n',
  )
}

initialize().catch((error) => {
  console.error(
    '初始化失败',
    error.code ?? '',
    error instanceof Error && error.constructor === Error
      ? error.message
      : '请检查连接、模板资源和数据库迁移。',
  )

  process.exitCode = 1
})
