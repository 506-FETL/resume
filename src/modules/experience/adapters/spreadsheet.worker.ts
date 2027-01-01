import { read, utils } from '@e965/xlsx'
import { fileTypeFromBuffer } from 'file-type'
import type { CellObject, WorkBook, WorkSheet } from '@e965/xlsx'
import type {
  SpreadsheetRequest,
  SpreadsheetPage,
} from './files/spreadsheet-types'
import { decodeText } from './read-file/shared'

const PAGE_ROWS = 100
const MAX_CELLS = 100000
let workbook: WorkBook

async function readWorkbook(
  request: Extract<SpreadsheetRequest, { data: ArrayBuffer }>,
) {
  const { extension, data, mode } = request
  let input: string | ArrayBuffer = data

  if (extension === 'csv') {
    input =
      mode === 'extract'
        ? decodeText(data)
        : new TextDecoder('utf-8', { fatal: true }).decode(data)

    if (mode === 'extract' && input.includes('\0'))
      throw new Error('CSV 包含二进制内容，无法作为表格读取。')
  } else {
    const detected = await fileTypeFromBuffer(data)

    // 加密的 xlsx 也可能是复合文档，提取时交给解析器识别密码保护。
    const compound =
      detected?.ext === 'cfb' && (extension === 'xls' || mode === 'extract')

    if (
      !['xls', 'xlsx'].includes(extension) ||
      (!compound && detected?.ext !== extension)
    )
      throw new Error(
        mode === 'session'
          ? '表格格式与文件名不符，请选择完整的 Excel 文件。'
          : '表格格式与文件名不符，或文件已损坏。',
      )
  }

  return read(input, {
    type: typeof input === 'string' ? 'string' : 'array',
    cellHTML: false,
    cellFormula: false,
    bookVBA: false,
  })
}

function extractText(workbook: WorkBook) {
  const sheets = workbook.SheetNames.map((name) => {
    const sheet = workbook.Sheets[name]

    const cells = Object.entries(sheet)
      .filter(
        ([address, cell]) =>
          !address.startsWith('!') && (cell as CellObject).v != null,
      )
      .map(([address, cell]) => ({
        address,
        position: utils.decode_cell(address),
        text: utils.format_cell(cell as CellObject),
      }))
      .filter((cell) => cell.text.trim())
      .sort(
        (left, right) =>
          left.position.r - right.position.r ||
          left.position.c - right.position.c,
      )

    const lines: string[] = []
    let row = -1

    for (const cell of cells) {
      const content = `${cell.address}: ${cell.text}`

      if (cell.position.r === row) lines[lines.length - 1] += `\t${content}`
      else lines.push(content)

      row = cell.position.r
    }

    return { name, text: lines.join('\n') }
  })

  const text = sheets.some((sheet) => sheet.text)
    ? sheets.map((sheet) => `工作表：${sheet.name}\n${sheet.text}`).join('\n\n')
    : ''

  return text
}

function openPreview(book: WorkBook) {
  if (!book.SheetNames.length) throw new Error('文件中没有可读取的工作表。')

  let cells = 0

  for (const name of book.SheetNames) {
    const ref = book.Sheets[name]['!ref']

    if (!ref) continue

    const range = utils.decode_range(ref)

    cells += (range.e.r - range.s.r + 1) * (range.e.c - range.s.c + 1)

    if (cells > MAX_CELLS)
      throw new Error('表格范围较大，暂时无法在线预览，请下载原件查看。')
  }

  workbook = book

  return book.SheetNames
}

function preview(
  command: Extract<SpreadsheetRequest, { action: 'preview' }>,
): SpreadsheetPage {
  const sheet = workbook.Sheets[command.sheet]

  if (!sheet['!ref']) {
    return { html: '', page: 0, pages: 1, range: '' }
  }

  const range = utils.decode_range(sheet['!ref'])
  const pages = Math.ceil((range.e.r - range.s.r + 1) / PAGE_ROWS)
  const page = Math.min(command.page, pages - 1)
  const start = range.s.r + page * PAGE_ROWS
  const end = Math.min(start + PAGE_ROWS - 1, range.e.r)

  const ref = utils.encode_range({
    s: { r: start, c: range.s.c },
    e: { r: end, c: range.e.c },
  })

  const slice: WorkSheet = { ...sheet, '!ref': ref }

  // 合并单元格可跨越分页边界，后续页继续展示其左上角的已保存值。
  slice['!merges'] = sheet['!merges']
    ?.filter((merge) => merge.e.r >= start && merge.s.r <= end)
    .map((merge) => {
      const clipped = {
        s: { ...merge.s, r: Math.max(start, merge.s.r) },
        e: { ...merge.e, r: Math.min(end, merge.e.r) },
      }

      if (merge.s.r < start)
        slice[utils.encode_cell(clipped.s)] = sheet[utils.encode_cell(merge.s)]

      return clipped
    })

  return {
    html: utils.sheet_to_html(slice, { header: '', footer: '' }),
    page,
    pages,
    range: ref,
  }
}

self.onmessage = async (event: MessageEvent<SpreadsheetRequest>) => {
  const command = event.data

  try {
    if (command.mode === 'session') {
      const value =
        command.action === 'open'
          ? openPreview(await readWorkbook(command))
          : preview(command)

      self.postMessage({ id: command.id, value })
    } else if (command.mode === 'extract') {
      self.postMessage({ text: extractText(await readWorkbook(command)) })
    } else {
      throw new Error('无法识别表格读取方式。')
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : ''

    if (command.mode === 'session') {
      self.postMessage({
        id: command.id,
        error: message || '表格无法读取，请选择未加密的完整文件。',
      })

      return
    }

    self.postMessage({
      error: /password|encrypt/i.test(message)
        ? '表格受密码保护，暂时无法读取。请解除密码保护后再读取。'
        : /[\u3400-\u9fff]/.test(message)
          ? message
          : '表格已损坏或无法解析，未能读取文字。',
    })
  }
}
