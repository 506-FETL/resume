import { strict as assert } from 'node:assert'
import {
  MAX_SUBMISSION_FILE_SIZE,
  validateSubmissionFile,
} from '../submission-file.ts'

const pdf = 'application/pdf'

const docx =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

Deno.test('投递附件识别 PDF 和 DOCX 的文件头，原样返回上传字节', async () => {
  for (const [name, type, header] of [
    ['履历.PDF', pdf, '%PDF-1.7\n'],
    ['履历.修订.DOCX', docx, 'PK\x03\x04'],
  ]) {
    const bytes = new TextEncoder().encode(header + '\0测试内容')
    const file = new File([bytes], name, { type })
    const result = await validateSubmissionFile(file)

    assert.equal(result.mime, type)
    assert.equal(result.extension, name.split('.').at(-1)?.toLowerCase())
    assert.deepEqual(result.bytes, bytes)
  }
})

Deno.test('拒绝超限、空文件以及后缀、MIME、文件头不符的投递原件', async () => {
  for (const file of [
    new File([], 'a.pdf', { type: pdf }),
    new File([new Uint8Array(MAX_SUBMISSION_FILE_SIZE + 1)], 'a.pdf', {
      type: pdf,
    }),
    new File(['%PDF-'], 'a.pdf.txt', { type: pdf }),
    new File(['%PDF-'], 'a.pdf', { type: docx }),
    new File(['PK\x03\x04'], 'a.pdf', { type: pdf }),
    new File(['PKxx'], 'a.docx', { type: docx }),
  ])
    await assert.rejects(validateSubmissionFile(file))
})
