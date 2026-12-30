import { expect, it, vi } from 'vitest'
import { createSharedResumeReader } from '../share-view'

it('等待口令与内容未更新时跳过模板校验，收到新内容才按需加载', async () => {
  const decode = vi.fn(async () => {
    throw Error('模板版本不一致')
  })

  const prepare = vi.fn()
  const read = createSharedResumeReader(decode)

  const open = (body: object) =>
    read('link', undefined, {
      opening: Promise.resolve(Response.json(body)),
      prepareDocument: prepare,
    })

  await expect(open({ needPassword: true })).resolves.toMatchObject({
    needPassword: true,
  })

  await expect(
    open({ not_modified: true, read_access_token: 'reader' }),
  ).resolves.toMatchObject({
    notModified: true,
    readAccessToken: 'reader',
    commentAccessToken: undefined,
  })

  expect(decode).not.toHaveBeenCalled()
  expect(prepare).toHaveBeenCalledOnce()

  const manifest = { templateVersion: 3 }

  await expect(
    open({ snapshot: {}, template_manifest: manifest }),
  ).rejects.toThrow('模板版本不一致')

  expect(prepare).toHaveBeenCalledTimes(2)
  expect(decode).toHaveBeenCalledExactlyOnceWith(manifest)
})
