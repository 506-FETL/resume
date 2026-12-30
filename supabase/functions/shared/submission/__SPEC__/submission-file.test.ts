import { strict as assert } from 'node:assert'
import { strToU8, zipSync } from 'npm:fflate@0.8.3'
import { PDFDocument } from 'npm:pdf-lib@1.17.1'
import { validateSubmissionFile } from '../submission-file.ts'

Deno.test('投递简历使用最后一个扩展名，大小写不同也能识别 PDF', async () => {
  const document = await PDFDocument.create()

  document.addPage()

  const bytes = await document.save({ useObjectStreams: false })
  const type = 'application/pdf'
  const valid = new File([new Uint8Array(bytes)], '简历.v2.PDF', { type })
  const result = await validateSubmissionFile(valid)

  assert.equal(result.extension, 'pdf')
  assert.equal(result.pageCount, 1)
  assert.equal(result.mime, type)
  assert.deepEqual(result.bytes, bytes)

  await assert.rejects(
    validateSubmissionFile(new File([valid], '简历.pdf.txt', { type })),
    /文件类型匹配/,
  )
})

Deno.test(
  '经历文件和投递共用的校验器能读取有多个点的 DOCX 文件名',
  async () => {
    const bytes = zipSync({
      '[Content_Types].xml': strToU8(
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
      ),
      '_rels/.rels': strToU8(
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="doc" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
      ),
      'word/document.xml': strToU8(
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body/></w:document>',
      ),
    })

    const type =
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

    const file = new File([new Uint8Array(bytes)], '履历.技术.修订.DOCX', {
      type,
    })

    const result = await validateSubmissionFile(file)

    assert.equal(result.extension, 'docx')
    assert.equal(result.mime, type)
  },
)
