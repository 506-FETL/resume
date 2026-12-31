import { expect, it, vi } from 'vitest'
import { db } from '../../../../lib/transport/supabase/__SPEC__/query-client'
import { createSubmissionMaterialReader } from '../submissions/material'

it('平台投递先核对模板，校验失败时不再转换正文，待补材料不启动解析', async () => {
  const template = vi.fn(() => {
    throw Error('模板版本冲突')
  })

  const snapshot = vi.fn(() => {
    throw Error('不应读取正文')
  })

  const read = createSubmissionMaterialReader({ template, snapshot })

  db.functions.invoke
    .mockResolvedValueOnce({ data: { kind: 'pending' } })
    .mockResolvedValueOnce({
      data: { kind: 'platform', templateManifest: { id: 'v3' } },
    })

  await expect(read('record')).resolves.toMatchObject({ kind: 'pending' })
  expect(template).not.toHaveBeenCalled()
  await expect(read('record')).rejects.toThrow('模板版本冲突')
  expect(template).toHaveBeenCalledExactlyOnceWith({ id: 'v3' })
  expect(snapshot).not.toHaveBeenCalled()
})

it('未知的材料类型和损坏的原件不能显示成待补或有效文件', async () => {
  const read = createSubmissionMaterialReader({
    template: vi.fn(),
    snapshot: vi.fn(),
  })

  const material = {
    kind: 'file',
    fileName: 'cv.pdf',
    fileMime: 'application/pdf',
    fileSize: 3,
  }

  db.functions.invoke
    .mockResolvedValueOnce({ data: { kind: 'unrecognized' } })
    .mockResolvedValueOnce({ data: material })
    .mockResolvedValueOnce({ data: { error: '原件不可用' } })
    .mockResolvedValueOnce({ data: material })
    .mockResolvedValueOnce({ data: new Blob(['xy']) })

  await expect(read('record')).rejects.toThrow('无法读取')
  await expect(read('record')).rejects.toThrow('无法读取')
  await expect(read('record')).rejects.toThrow('无法读取')
})
