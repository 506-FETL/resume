import { it, expect, vi, afterEach } from 'vitest'
import { utils, write } from '@e965/xlsx'
import { readExperienceFile } from '../../adapters/read-file'
import { readSpreadsheet } from '../../adapters/read-file/spreadsheet'
import { createSpreadsheetSession } from '../../adapters/files/spreadsheet-session'
import { extractExperienceText } from '../../domain/extract-text'

afterEach(() => {
  vi.unstubAllGlobals()
})

const encode = (text: string) => new TextEncoder().encode(text).buffer

function workbook() {
  const book = utils.book_new()

  const sheet = utils.aoa_to_sheet([
    ['项目', '年份'],
    ['简历', 2026],
  ])

  sheet.A100 = { t: 's', v: '跨页' }
  sheet['!merges'] = [utils.decode_range('A100:A101')]
  sheet['!ref'] = 'A1:B101'
  utils.book_append_sheet(book, sheet, '项目')
  utils.book_append_sheet(book, {}, '空白')

  return write(book, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer
}

async function scope() {
  const worker = {
    postMessage: vi.fn(),
    onmessage: async (_event: MessageEvent) => {},
  }

  vi.stubGlobal('self', worker)
  vi.resetModules()
  await import('../../adapters/spreadsheet.worker')

  return async (data: unknown) => {
    await worker.onmessage(new MessageEvent('message', { data }))

    return worker.postMessage.mock.calls.at(-1)![0]
  }
}

it('表格预览按百行分页，合并单元格跨页仍显示原值，页数与空表独立', async () => {
  const send = await scope()

  const open = { mode: 'session', action: 'open', extension: 'xlsx', id: 0 }

  expect(await send({ ...open, data: workbook() })).toEqual({
    id: 0,
    value: ['项目', '空白'],
  })

  expect(
    await send({
      mode: 'extract',
      extension: 'csv',
      data: encode('另一份表格'),
    }),
  ).toMatchObject({ text: expect.stringContaining('另一份表格') })

  const page = {
    mode: 'session',
    action: 'preview',
    sheet: '项目',
    id: 1,
    page: 9,
  }

  const { value } = await send(page)

  expect(value).toMatchObject({ page: 1, pages: 2, range: 'A101:B101' })
  expect(value.html).toContain('跨页')

  expect(await send({ ...page, sheet: '空白' })).toMatchObject({
    value: { html: '', pages: 1, page: 0 },
  })

  expect(await send({ ...open, data: encode('invalid file') })).toMatchObject({
    id: 0,
    error: expect.stringContaining('格式与文件名不符'),
  })

  const csv = 'a,b\n'.repeat(50001)

  expect(
    await send({ ...open, extension: 'csv', data: encode(csv) }),
  ).toMatchObject({ error: expect.stringContaining('范围较大') })
})

it('提取按行列保留单元格地址，跳过空值，二进制伪装和格式错配单独报错', async () => {
  const send = await scope()

  const csv = (text: string) =>
    send({ mode: 'extract', data: encode(text), extension: 'csv' })

  expect((await csv('甲,,乙\n丙,4,')).text).toContain(
    'A1: 甲\tC1: 乙\nA2: 丙\tB2: 4',
  )

  expect((await csv('a\0b')).error).toContain('二进制')

  expect(
    (await send({ mode: 'extract', extension: 'xlsx', data: workbook() })).text,
  ).toContain('A100: 跨页')

  expect(
    (
      await send({
        mode: 'extract',
        extension: 'xls',
        data: encode('not a workbook'),
      })
    ).error,
  ).toContain('格式与文件名不符')
})

it('工作线程成功、出错或取消时都能结束，预览服务故障通知所有等待者', async () => {
  const terminate = vi.fn()
  const posted = vi.fn()
  const controller = new AbortController()
  let mode = 'success'

  vi.stubGlobal(
    'Worker',
    class {
      terminate = terminate
      onmessage!: (event: MessageEvent) => void
      onerror!: () => void
      postMessage(data: unknown) {
        posted(data)

        if (mode === 'success')
          this.onmessage(
            new MessageEvent('message', { data: { text: '第一行' } }),
          )
        else if (mode === 'reject')
          this.onmessage(
            new MessageEvent('message', { data: { error: '解析失败' } }),
          )
        else if (mode === 'cancel') controller.abort()
        else queueMicrotask(() => this.onerror())
      }
    },
  )

  expect(
    (await readExperienceFile(new Blob(['x']), 'a.csv')).blocks[0].text,
  ).toBe('第一行')

  expect(posted).toHaveBeenCalledWith(
    expect.objectContaining({ mode: 'extract', extension: 'csv' }),
  )

  expect(terminate).toHaveBeenCalledOnce()
  mode = 'reject'
  await expect(readSpreadsheet(encode('1'), 'csv')).rejects.toThrow('解析失败')
  mode = 'cancel'

  await expect(
    readSpreadsheet(encode('1'), 'csv', controller.signal),
  ).rejects.toMatchObject({ name: 'AbortError' })

  mode = 'error'
  await expect(readSpreadsheet(encode('1'), 'csv')).rejects.toThrow('无法加载')

  const preview = createSpreadsheetSession()

  const pages = await Promise.allSettled([
    preview.preview('项目', 0),
    preview.preview('项目', 1),
  ])

  expect(posted).toHaveBeenLastCalledWith({
    mode: 'session',
    id: 1,
    action: 'preview',
    sheet: '项目',
    page: 1,
  })

  expect(pages.every((p) => p.status === 'rejected')).toBe(true)
  await expect(preview.preview('项目', 0)).rejects.toThrow('无法加载')
  preview.dispose()

  await expect(preview.preview('项目', 0)).rejects.toMatchObject({
    name: 'AbortError',
  })
})

it('长资料按标点和完整字符拆分，块坐标可回读，并拒绝超出上限与空白输入', () => {
  const first = '一'.repeat(1900) + '。'
  const text = first + '二'.repeat(2399) + '😀结束'
  const value = extractExperienceText('  ' + text + '\r\n\r\n第二段 ')

  expect(value.blocks[0].text).toBe(first)
  expect(value.blocks[2].text).toBe('😀结束')

  for (const block of value.blocks)
    expect(value.text.slice(block.start, block.end)).toBe(block.text)
  expect(() => extractExperienceText(' '.repeat(3))).toThrow('填写')
  expect(() => extractExperienceText('字'.repeat(60001))).toThrow('超过')
})

it('原件按 BOM、GB18030 或 UTF-8 解码，区分空文件、损坏、取消和不支持格式', async () => {
  const decode = (...bytes: number[]) =>
    readExperienceFile(new Blob([new Uint8Array(bytes)]), 'cv.TXT')

  for (const bytes of [
    [255, 254, 45, 78],
    [254, 255, 78, 45],
    [214, 208],
  ])
    expect((await decode(...bytes)).text).toBe('中')
  expect((await decode()).warning).toContain('没有可读取')
  await expect(decode(255, 254, 45)).rejects.toThrow('编码不完整')
  await expect(decode(255)).rejects.toThrow('无法识别')
  await expect(decode(0)).rejects.toThrow('二进制')

  await expect(readExperienceFile(new Blob(), 'x.ppt')).rejects.toThrow(
    '不支持',
  )

  await expect(
    readExperienceFile(new Blob(), 'x.md', AbortSignal.abort()),
  ).rejects.toMatchObject({ name: 'AbortError' })
})
