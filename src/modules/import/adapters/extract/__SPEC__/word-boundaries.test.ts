// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import { strToU8, zipSync } from 'fflate'
import { readExperienceFile } from '@/modules/experience/adapters/read-file'
import { extractResumeFile } from '../extract-file'
import { extractDocx } from '../docx'
import { validateText } from '../file-input'
import { MAX_DOCX_XML_BYTES } from '../../../domain/const'

function archive(xml = '<p><t>正文</t><p><t>文本框</t></p></p>', mtime?: Date) {
  return zipSync(
    {
      'word/document.xml': strToU8(xml),
      'word/footer1.xml': strToU8('<p><t>页脚</t></p>'),
      'word/header1.xml': strToU8('<p><t>页眉</t></p>'),
      'word/styles.xml': strToU8('<p><t>排除</t></p>'),
    },
    { mtime },
  ).slice().buffer
}

const original = (data: ArrayBuffer) => {
  const blob = new Blob([data])

  Object.defineProperty(blob, 'arrayBuffer', { value: async () => data })

  return readExperienceFile(blob, 'cv.docx')
}

it('简历导入和档案原件只读一次文本框，原件保留独立的段落编号', async () => {
  const data = archive()
  const imported = await extractResumeFile(new File([data], 'cv.DOCX'))
  const stored = await original(data)

  expect(imported.text).toBe('页眉\n正文\n文本框\n页脚')
  expect(stored.text).toBe(imported.text)

  expect(stored.blocks).toEqual(
    imported.blocks.map((b) => ({ ...b, id: 'f1-' + b.id })),
  )
})

it.each([
  ['签名', 0, 0, '目录'],
  ['加密', 8, 1, '密码'],
  ['名称越界', 28, 65535, '目录'],
] as const)(
  '导入按实际正文流读取，存档原件仍检查 DOCX 目录（%s）',
  async (_name, offset, value, reason) => {
    const data = archive()
    const view = new DataView(data)

    view.setUint16(
      view.getUint32(data.byteLength - 6, true) + offset,
      value,
      true,
    )

    expect((await extractDocx(data)).text).toContain('正文')
    await expect(original(data)).rejects.toThrow(reason)
  },
)

it('跨分片读取大段 DOCX 正文时保留连续文本，并可在片间取消', async () => {
  const data = zipSync(
    {
      'word/document.xml': strToU8('<p><t>' + '简'.repeat(30000) + '</t></p>'),
    },
    { level: 0 },
  ).slice().buffer

  expect((await extractDocx(data)).text).toBe('简'.repeat(30000))

  const controller = new AbortController()

  setTimeout(() => controller.abort(), 0)

  await expect(extractDocx(data, controller.signal)).rejects.toMatchObject({
    name: 'AbortError',
  })
})

it('按实际解压体积限制内容，不依赖目录声明大小或条目数', async () => {
  const data = archive()
  const view = new DataView(data)
  const cursor = view.getUint32(data.byteLength - 6, true)

  view.setUint32(cursor + 24, MAX_DOCX_XML_BYTES + 1, true)
  view.setUint16(data.byteLength - 12, 2049, true)
  expect((await extractDocx(data)).text).toContain('正文')

  const oversized = archive('a'.repeat(MAX_DOCX_XML_BYTES + 1))
  const xml = new DataView(oversized)

  xml.setUint32(xml.getUint32(oversized.byteLength - 6, true) + 24, 256, true)
  await expect(extractDocx(oversized)).rejects.toThrow('正文解压后过大')
})

it('缺失正文、截断目录、加密签名和损坏 XML 分别提示', async () => {
  const missing = zipSync({ 'word/other.xml': strToU8('x') }).slice().buffer

  await expect(extractDocx(missing)).rejects.toThrow('正文不完整')
  await expect(original(missing)).rejects.toThrow('没有 DOCX 正文')
  await expect(original(new ArrayBuffer(32))).rejects.toThrow('不完整')
  await expect(original(archive('<p>'))).rejects.toThrow('正文格式错误')

  const encrypted = new Uint8Array([
    0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1,
  ])

  await expect(original(encrypted.buffer)).rejects.toThrow('密码')

  await expect(
    extractResumeFile(new File([encrypted], 'cv.docx')),
  ).rejects.toThrow('加密')
})

it('读取前拒绝错误文件，读取中响应取消和文件系统失败', async () => {
  for (const [name, message] of [
    ['a.doc', 'DOCX'],
    ['a.xls', '仅支持'],
    ['a.pdf', '为空'],
  ]) {
    await expect(extractResumeFile(new File([], name))).rejects.toThrow(message)
  }

  const file = new File(['x'], 'x.docx')
  const controller = new AbortController()
  const task = extractResumeFile(file, controller.signal)

  controller.abort()
  await expect(task).rejects.toMatchObject({ name: 'AbortError' })

  vi.spyOn(FileReader.prototype, 'readAsArrayBuffer').mockImplementation(
    function (this: FileReader) {
      this.dispatchEvent(new ProgressEvent('error'))
    },
  )

  await expect(extractResumeFile(file)).rejects.toThrow('无法读取文件')
  expect(() => validateText('   ')).toThrow('没有可读取')
  expect(() => validateText('a'.repeat(60001))).toThrow('超过')
})

it('读取前检查总文件大小，对不完整目录和非法 XML 保留各自的错误原因', async () => {
  const tooBig = new File(['x'], 'large.docx')

  Object.defineProperty(tooBig, 'size', { value: 10 * 1024 * 1024 + 1 })
  await expect(extractResumeFile(tooBig)).rejects.toThrow('文件超过')

  const truncated = new File([new ArrayBuffer(44)], 'truncated.docx')

  await expect(extractResumeFile(truncated)).rejects.toThrow('正文不完整')

  const unsafe = new File(
    [archive('<!DOCTYPE p><p><t>原文</t></p>')],
    'unsafe.docx',
  )

  await expect(extractResumeFile(unsafe)).rejects.toThrow('不支持的 XML 声明')

  const invalid = zipSync({
    'word/document.xml': new Uint8Array([255, 254, 254]),
  })

  await expect(
    extractResumeFile(new File([invalid.slice().buffer], 'invalid.docx')),
  ).rejects.toThrow('文件已损坏或无法解析')
})

it('段落内部显式换行和制表符按原顺序提取', async () => {
  const document = archive(
    '<p><t>姓名</t><tab/><t>小林</t><br/><t>经历</t><cr/><t>工作</t></p>',
  )

  const imported = await extractDocx(document)

  expect(imported.text).toContain('姓名\t小林\n经历\n工作')
})

it('实际正文缺失或相同条目重复时拒绝导入', async () => {
  const data = archive()
  const bytes = new Uint8Array(data)

  bytes[30] = 120
  await expect(extractDocx(data)).rejects.toThrow('正文不完整')

  const repeated = new Uint8Array(data.byteLength * 2)

  repeated.set(new Uint8Array(archive()))
  repeated.set(new Uint8Array(archive()), data.byteLength)
  await expect(extractDocx(repeated.buffer)).rejects.toThrow('重复正文')
})
