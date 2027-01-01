import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import {
  mkdtemp,
  readFile,
  realpath,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, sep } from 'node:path'
import { test } from 'node:test'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { officeFixtures } from './fixtures.mjs'
import { verifyPreview } from './verify-preview.mjs'

const entrypoint = 'api/experience-file-view.mjs'
const server = 'server/experience-file-view'

async function buildFunction(workspace) {
  assert.ok(
    process.env.OFFICE_BUILDER_ROOT,
    '请指定安装 Vercel Node 构建器的目录。',
  )

  const require = createRequire(
    join(process.env.OFFICE_BUILDER_ROOT, 'package.json'),
  )

  const { build } = require('@vercel/node')
  const { glob } = require('@vercel/build-utils')
  const { functions } = JSON.parse(await readFile('vercel.json', 'utf8'))
  const workPath = process.cwd()

  // 使用 CI 已安装的 pnpm 工作区，保留构建器的文件追踪和 vercel-build 步骤。
  const { output } = await build({
    entrypoint,
    workPath,
    files: await glob(entrypoint, workPath),
    config: {
      ...functions[entrypoint],
      nodeVersion: '24.x',
      functions: { [entrypoint]: { installCommand: '' } },
    },
    meta: { skipDownload: true },
  })

  assert.equal(output.runtime, 'nodejs24.x')
  assert.equal(output.handler, entrypoint)

  const archive = join(workspace, 'function.zip')
  const root = join(workspace, 'function')

  await writeFile(archive, await output.createZip())
  execFileSync('unzip', ['-qq', archive, '-d', root])

  // 解包后再解析，避免误用仓库里的依赖，或遗漏 pnpm 链接指向的物理文件。
  const path = await realpath(root)
  const resolve = createRequire(join(path, server, 'render.mjs')).resolve

  const wasm = dirname(
    resolve('@deepseek-ai/libreoffice-kit-wasm/package.json'),
  )

  const fonts = dirname(
    resolve('@yudaocode/univer-pdf-fonts/fonts/NotoSansSC-Regular.ttf'),
  )

  for (const file of [
    resolve('@deepseek-ai/libreoffice-kit'),
    resolve('pdf-lib'),
    join(wasm, 'assets/dsoffice.wasm'),
    join(wasm, 'assets/dsoffice.data'),
    join(fonts, 'NotoSansSC-Regular.ttf'),
    join(fonts, 'NotoSansSC-Bold.ttf'),
    join(fonts, '../OFL.txt'),
  ]) {
    assert.ok((await realpath(file)).startsWith(path + sep), file)
    assert.ok((await stat(file)).size > 0, file)
  }

  return path
}

async function listen(t, handler) {
  const listener = createServer(handler)

  listener.listen(0, '127.0.0.1')
  await once(listener, 'listening')
  t.after(() => listener.close())

  return 'http://127.0.0.1:' + listener.address().port
}

async function checkPdf(office, workspace, fixture) {
  const inputPath = join(workspace, fixture.filename)
  const outputPath = inputPath + '.pdf'

  await writeFile(inputPath, fixture.bytes)

  const { backend } = await office.render({ inputPath, outputPath })

  assert.equal(backend, 'wasm')

  const task = getDocument({
    data: new Uint8Array(await readFile(outputPath)),
    useSystemFonts: false,
  })

  try {
    const pdf = await task.promise
    const pageNumber = fixture.target.sheet ? 2 : 1

    assert.equal(pdf.numPages, pageNumber)

    const page = await pdf.getPage(pageNumber)
    const { items } = await page.getTextContent()

    const text = items
      .map((item) => item.str)
      .join('')
      .replace(/\s/g, '')

    assert.ok(text.includes(fixture.text))
  } finally {
    await task.destroy()
  }
}

test('Vercel 独立函数包渲染 Office 文档', async (t) => {
  const workspace = await mkdtemp(join(tmpdir(), 'office-preview-'))

  t.after(() => rm(workspace, { recursive: true, force: true }))

  const token = randomUUID()
  const fixtures = await officeFixtures()
  const key = 'sb_publishable_office_test'

  const source = await listen(t, async (request, response) => {
    if (
      request.method !== 'POST' ||
      request.url !== '/functions/v1/experience-sources' ||
      request.headers.apikey !== key
    )
      return response.writeHead(400).end()

    if (request.headers.authorization !== 'Bearer ' + token) {
      response.writeHead(403).end()

      return
    }

    assert.equal(request.headers['content-type'], 'application/json')

    const input = await new Request(source, {
      method: 'POST',
      headers: request.headers,
      body: request,
      duplex: 'half',
    }).json()

    const file = fixtures.find(
      ({ target }) =>
        target.sourceId === input.sourceId &&
        target.versionId === input.versionId,
    )

    if (input.action !== 'download' || !file)
      return response.writeHead(400).end()

    response
      .writeHead(200, {
        'Content-Type': file.type,
        'Content-Disposition':
          "attachment; filename*=UTF-8''" + encodeURIComponent(file.filename),
      })
      .end(file.bytes)
  })

  Object.assign(process.env, {
    VITE_SUPABASE_URL: 'https://p0.invalid',
    VITE_SUPABASE_PUBLISHABLE_KEY: key,
    VITE_EXPERIENCE_SOURCES_FUNCTION_REGION: 'auto',
    VITE_SUPABASE_FUNCTION_REGION: 'auto',
  })

  const root = await buildFunction(workspace)

  process.env.VITE_SUPABASE_URL = source

  const { default: handler } = await import(join(root, entrypoint))
  const { officeConverter } = await import(join(root, server, 'render.mjs'))
  const office = await officeConverter()

  t.after(() => office.dispose())

  for (const file of fixtures)
    await t.test(file.filename + ' 导出 PDF 并读回中文正文', () =>
      checkPdf(office, workspace, file),
    )

  await t.test('匿名与无权访问被拒绝，授权下载可按页和工作表查看', async () => {
    const origin = await listen(t, handler)

    await verifyPreview(origin, token, fixtures)
  })
})
