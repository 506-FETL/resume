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
  '拒绝异常 DOCX 目录（%s）',
  async (_name, offset, value, reason) => {
    const data = archive()
    const view = new DataView(data)

    view.setUint16(
      view.getUint32(data.byteLength - 6, true) + offset,
      value,
      true,
    )

    await expect(extractDocx(data)).rejects.toThrow(reason)
    await expect(original(data)).rejects.toThrow(reason)
  },
)

it('校验目录、正文声明大小和实际解压体积', async () => {
  const data = archive()
  const view = new DataView(data)
  const cursor = view.getUint32(data.byteLength - 6, true)

  view.setUint32(cursor + 24, MAX_DOCX_XML_BYTES + 1, true)
  await expect(extractDocx(data)).rejects.toThrow('解压后的内容过大')
  view.setUint16(data.byteLength - 12, 2049, true)
  await expect(extractDocx(data)).rejects.toThrow('结构异常')

  const oversized = archive('a'.repeat(MAX_DOCX_XML_BYTES + 1))
  const xml = new DataView(oversized)

  xml.setUint32(xml.getUint32(oversized.byteLength - 6, true) + 24, 256, true)
  await expect(extractDocx(oversized)).rejects.toThrow('正文解压后过大')
})

it('缺失正文、截断目录、加密签名和损坏 XML 分别提示', async () => {
  const missing = zipSync({ 'word/other.xml': strToU8('x') }).slice().buffer

  await expect(extractDocx(missing)).rejects.toThrow('有效的 DOCX')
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

  await expect(extractResumeFile(truncated)).rejects.toThrow('DOCX 文件已损坏')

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

it.each([52, 54, 55])(
  '目录与压缩条目的正文名称不一致时拒绝假完整正文（17:%i）',
  async (minute) => {
    const data = archive(undefined, new Date(2026, 11, 22, 17, minute, 22))
    // 本地文件头固定为 30 字节。二进制时间戳解码成 UTF-8 后，字符索引可能比字节偏移少一到两位。
    const header = new DataView(data)

    expect(header.getUint32(0, true)).toBe(0x04034b50)

    const name = new Uint8Array(data, 30, header.getUint16(26, true))

    expect(new TextDecoder().decode(name)).toBe('word/document.xml')
    name[0] = 120
    await expect(extractDocx(data)).rejects.toThrow('正文不完整')
  },
)
