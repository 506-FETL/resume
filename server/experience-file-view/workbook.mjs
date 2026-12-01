import { FileViewError } from './errors.mjs'
import { readFile } from 'node:fs/promises'
import { PDFArray, PDFDict, PDFDocument, PDFName } from 'pdf-lib'

export async function printedWorksheetPage(pdfPath, requestedSheet, page) {
  const pdf = await PDFDocument.load(await readFile(pdfPath))

  const pages = new Map(
    pdf.getPages().map((part, index) => [part.ref.toString(), index + 1]),
  )

  const outlines = pdf.catalog.lookupMaybe(PDFName.of('Outlines'), PDFDict)
  const sheets = []
  let item = outlines?.lookupMaybe(PDFName.of('First'), PDFDict)

  // Calc 导出 PDF 时会为每个实际打印的工作表创建书签，图表也排在对应打印页中。
  while (item) {
    const title = item.lookup(PDFName.of('Title'))
    const dest = item.lookupMaybe(PDFName.of('Dest'), PDFArray)
    const number = dest && pages.get(dest.get(0).toString())

    if (number && title?.decodeText)
      sheets.push({ name: title.decodeText(), number })

    item = item.lookupMaybe(PDFName.of('Next'), PDFDict)
  }

  const index = requestedSheet
    ? sheets.findIndex((sheet) => sheet.name === requestedSheet)
    : 0

  const sheet = sheets[index]

  if (!sheet)
    throw new FileViewError(
      requestedSheet
        ? '找不到这个工作表的可打印页面，请核对工作表名称。'
        : '这份工作簿没有可查看的工作表页面。',
    )

  const count =
    (sheets[index + 1]?.number ?? pdf.getPageCount() + 1) - sheet.number

  if (page > count)
    throw new FileViewError(
      `工作表“${sheet.name}”共有 ${count} 个打印页，请重新选择页码。`,
    )

  return {
    number: sheet.number + page - 1,
    count,
    label: `工作表“${sheet.name}” · 第 ${page} 页（共 ${count} 页）`,
  }
}
