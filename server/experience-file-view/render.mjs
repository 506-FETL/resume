import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { createConverter } from '@deepseek-ai/libreoffice-kit'
import { FileViewError } from './errors.mjs'
import { printedWorksheetPage } from './workbook.mjs'

const oleSignature = Buffer.from('d0cf11e0a1b11ae1', 'hex')
const require = createRequire(import.meta.url)
let engine

export function officeConverter() {
  engine ??= createConverter({
    // 固定使用同一套可随 Vercel 分发的 WASM 引擎；宿主无需安装 Office。
    resolveEnginePackage(name) {
      if (name === '@deepseek-ai/libreoffice-kit-wasm')
        return require.resolve('@deepseek-ai/libreoffice-kit-wasm/package.json')

      throw Object.assign(new Error('使用 WASM 渲染。'), {
        code: 'MODULE_NOT_FOUND',
      })
    },
    fontDirectories: [
      dirname(
        require.resolve('@yudaocode/univer-pdf-fonts/fonts/NotoSansSC-Regular.ttf'),
      ),
    ],
    initialFontFamilies: ['Noto Sans SC'],
    fontMetadataCacheDirectory: false,
  }).catch((error) => {
    engine = undefined

    throw error
  })

  return engine
}

export async function renderOfficeView(bytes, extension, target, signal) {
  // 需要打开密码的 OOXML 用复合文档容器保存，不能作为普通 ZIP 交给渲染器。
  const data = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)

  if (
    ['docx', 'xlsx', 'pptx'].includes(extension) &&
    data.subarray(0, oleSignature.length).equals(oleSignature) &&
    ['EncryptionInfo', 'EncryptedPackage'].every((stream) =>
      data.includes(Buffer.from(stream + '\0', 'utf16le')),
    )
  )
    throw new FileViewError('文件受密码保护，请解除打开密码后再查看。')

  const workspace = await mkdtemp(join(tmpdir(), 'experience-view-'))
  const original = join(workspace, 'original.' + extension)

  try {
    signal?.throwIfAborted()
    await writeFile(original, bytes)

    const office = await officeConverter()
    const page = target.page ?? 1
    let renderPath = original
    let number = page
    let sheet

    if (['xls', 'xlsx', 'ods'].includes(extension)) {
      renderPath = join(workspace, 'workbook.pdf')

      await office.render(
        { inputPath: original, outputPath: renderPath },
        signal,
      )

      sheet = await printedWorksheetPage(renderPath, target.sheet, page)

      number = sheet.number
    } else if (target.sheet)
      throw new FileViewError('只有工作簿可以按工作表名称查看。')

    for (const dpi of [144, 96, 48, 24]) {
      const view = await office
        .renderImages(
          {
            inputPath: renderPath,
            outputDir: join(workspace, 'page-' + dpi),
            pages: [number],
            dpi,
          },
          signal,
        )
        .catch((error) => {
          if (error.code === 'output-too-large') return null

          throw error
        })

      signal?.throwIfAborted()

      if (
        view?.images.length === 1 &&
        view.images[0].byteLength <= 4 * 1024 * 1024
      )
        return {
          image: await readFile(view.images[0].path),
          label: sheet?.label ?? `第 ${page} / ${view.pageCount} 页`,
          pageCount: sheet?.count ?? view.pageCount,
        }
    }

    throw new FileViewError('这一页的画面过大，暂时无法传送。')
  } catch (error) {
    const count = /Selected page lies outside the (\d+)-page document/.exec(
      error.message,
    )?.[1]

    if (count)
      throw new FileViewError(`这份文件共有 ${count} 页，请重新选择页码。`)

    throw error
  } finally {
    await rm(workspace, { recursive: true, force: true })
  }
}
