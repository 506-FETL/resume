import { utils, write } from '@e965/xlsx'
import { Document, Packer, Paragraph, TextRun } from 'docx'

export async function officeFixtures() {
  const title = '中文履历项目实践'
  const sheet = '岗位清单'

  const document = new Document({
    sections: [
      {
        children: [
          new Paragraph({
            children: [new TextRun({ text: title, font: 'Noto Sans SC' })],
          }),
        ],
      },
    ],
  })

  const workbook = utils.book_new()

  for (const name of ['封面', sheet]) {
    const table = utils.aoa_to_sheet([[name], ['演示记录', 28]])

    table['!cols'] = [{ wch: 24 }]
    utils.book_append_sheet(workbook, table, name)
  }

  return [
    {
      target: {
        sourceId: '00000000-0000-4000-8000-000000000001',
        versionId: '00000000-0000-4000-8000-000000000002',
      },
      filename: '履历.docx',
      type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      bytes: await Packer.toBuffer(document),
      text: title,
      label: '第 1 / 1 页',
    },
    {
      target: {
        sourceId: '00000000-0000-4000-8000-000000000003',
        versionId: '00000000-0000-4000-8000-000000000004',
        sheet,
      },
      filename: '岗位.xlsx',
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      bytes: write(workbook, { type: 'buffer', bookType: 'xlsx' }),
      text: sheet,
      label: '工作表“岗位清单” · 第 1 页（共 1 页）',
    },
  ]
}
