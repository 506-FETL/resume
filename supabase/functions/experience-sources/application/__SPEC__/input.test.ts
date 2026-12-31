import { strict as assert } from 'node:assert'
import { parseExperienceInput } from '../../protocol/input.ts'
import { validateExperienceFile } from '../../storage/files.ts'

function upload(kind: string, text = '', blocks: unknown[] = []) {
  const input = parseExperienceInput({
    action: 'save-archive',
    operationId: crypto.randomUUID(),
    name: '测试资料',
    extracted: {
      kind,
      text,
      blocks,
      sourceName: '示例.bin',
      extractorVersion: 1,
    },
  })

  assert.equal(input.action, 'save')

  return input.extracted
}

Deno.test(
  '职业档案仅接收原文件或粘贴文字，拒绝伪装的旧格式和非法文本',
  async () => {
    for (const kind of [
      'pdf',
      'docx',
      'image',
      'spreadsheet',
      'text',
      'markdown',
    ])
      assert.throws(() => upload(kind))
    assert.throws(() => upload('file', '附带正文'))
    assert.throws(() => upload('paste', '非法\0字符'))
    assert.throws(() => upload('paste', '文'.repeat(60001)))

    const source = upload('paste', '资料', [
      { id: 'a', text: '资料', start: 0, end: 2 },
    ])

    const file = new File(['示例'], '示例.bin')

    await assert.rejects(validateExperienceFile(file, source))
    await assert.rejects(validateExperienceFile(null, upload('file')))

    await assert.rejects(
      validateExperienceFile(new File(['数据'], '其他.bin'), upload('file')),
    )

    assert.deepEqual(
      (await validateExperienceFile(file, upload('file'))).bytes,
      await file.arrayBuffer(),
    )
  },
)

Deno.test('换版使用资料编号和原修订，新建必须有操作号', () => {
  const sourceId = crypto.randomUUID()
  const expectedVersionId = crypto.randomUUID()
  const data = { name: '更新资料', extracted: upload('paste', '项目复盘') }

  const command = {
    ...data,
    action: 'replace-archive',
    sourceId,
    expectedVersionId,
  }

  const input = parseExperienceInput(command)

  assert.equal(input.action, 'save')
  assert.equal(input.sourceId, sourceId)
  assert.equal(input.expectedVersionId, expectedVersionId)
  assert.equal('operationId' in input, false)

  assert.throws(() =>
    parseExperienceInput({ ...command, expectedVersionId: undefined }),
  )

  assert.throws(() => parseExperienceInput({ ...data, action: 'save-archive' }))
})
