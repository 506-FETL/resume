import { expect, test } from 'vitest'
import { readFileRequest } from '../../../supabase/functions/shared/http/file-request'

test('普通投递直接读 JSON，上传保留文件名、大小和每一个字节', async () => {
  const input = { action: 'record' }

  const request = (body: BodyInit) =>
    new Request('http://localhost/job-submissions', { method: 'POST', body })

  expect(await readFileRequest(request(JSON.stringify(input)))).toEqual({
    input,
    file: null,
  })

  const body = new FormData()
  const bytes = new Uint8Array([37, 80, 68, 70, 45, 0, 128, 255])

  body.set('input', JSON.stringify(input))
  body.set('file', new File([bytes], 'original.pdf'))

  const parsed = await readFileRequest(request(body))

  expect(parsed.file?.name).toBe('original.pdf')
  expect(new Uint8Array(await parsed.file!.arrayBuffer())).toEqual(bytes)
})
