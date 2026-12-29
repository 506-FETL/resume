import { expect, it, vi } from 'vitest'
import { bindReleaseCreation } from '../create-release'
import { bindCurrentRelease } from '../current-release'
import { ShareInsertRejected } from '../../contracts/publication'
import {
  currentInput,
  historyInput,
  source,
  frozen,
  creationPorts,
  context,
} from './fixtures'

it('岗位关联已变更时，固化历史版本和创建分享都不执行', async () => {
  const ports = creationPorts()
  const create = bindReleaseCreation(ports)

  await expect(
    create(
      'other',
      currentInput,
      { purpose: 'application', jobId: 'job' },
      context(),
    ),
  ).rejects.toThrow('简历已更换')

  expect(ports.projectFreeze).not.toHaveBeenCalled()
  expect(ports.insert).not.toHaveBeenCalled()
})

it('冻结和创建共同超时，不重试或清理', async () => {
  const ports = creationPorts()
  const create = bindReleaseCreation(ports)
  const timeout = new Error('超时')

  ports.insert.mockRejectedValueOnce(timeout)

  await expect(
    create(
      'resume',
      currentInput,
      { purpose: 'application', jobId: 'job' },
      context(),
    ),
  ).rejects.toMatchObject({ phase: 'freeze-unknown', cause: timeout })

  expect(ports.prepareFreeze).toHaveBeenCalledExactlyOnceWith(
    'resume',
    '用于投递公司的版本',
    'job',
  )

  expect(ports.projectFreeze).toHaveBeenCalledWith(
    expect.objectContaining({
      command: expect.objectContaining({
        companyId: 'job',
        versionName: '用于投递公司的版本',
      }),
    }),
  )

  expect(ports.insert).toHaveBeenCalledExactlyOnceWith(
    'resume',
    expect.objectContaining({ freeze: expect.any(Object) }),
    expect.objectContaining({
      purpose: 'application',
      allowComments: false,
      password: null,
    }),
    expect.any(Function),
  )

  expect(ports.inspect).not.toHaveBeenCalled()
  expect(ports.acknowledge).not.toHaveBeenCalled()
})

it('密码和创建命令一起提交，明确拒绝时整笔回滚', async () => {
  const ports = creationPorts()
  const create = bindReleaseCreation(ports)
  const failure = new ShareInsertRejected('密码设置失败')

  ports.insert.mockRejectedValueOnce(failure)

  await expect(
    create(
      'resume',
      historyInput,
      { password: 'secret', purpose: 'showcase', showEmail: true },
      context(),
    ),
  ).rejects.toBe(failure)

  expect(ports.insert).toHaveBeenCalledWith(
    'resume',
    frozen,
    expect.objectContaining({
      password: 'secret',
      showEmail: true,
      showPhone: false,
      allowComments: false,
    }),
    expect.any(Function),
  )

  expect(ports.acknowledge).not.toHaveBeenCalled()
})

function workingVersions(matchOnRead: number) {
  let revision = 0

  const readVersion = vi.fn(async () => {
    revision += 1

    return {
      versionId: 17,
      documentRevision: revision,
      projectionReferenceDate: '2026-05-0' + revision,
      snapshot:
        revision === matchOnRead ? source.snapshot : { ...source.snapshot },
    }
  })

  const sync = vi
    .fn<Parameters<typeof bindCurrentRelease>[0]['sync']>()
    .mockResolvedValue({
      versionId: 17,
      documentRevision: 2,
      documentHash: '已保存',
    })

  const resolve = bindCurrentRelease({
    readVersion,
    sync,
    project: (snapshot, projectionReferenceDate) => ({
      document: { version: 1, projectionReferenceDate, nodes: [] },
      documentHash: snapshot === source.snapshot ? '已保存' : '旧数据',
    }),
  })

  const saved = vi.fn(async () => source)

  return { saved, readVersion, sync, resolve: () => resolve('resume', saved) }
}

it('正文已一致时只读取一次，发布使用原版本修订', async () => {
  const { readVersion, sync, resolve } = workingVersions(1)

  expect(await resolve()).toMatchObject({ versionId: 17, documentRevision: 1 })
  expect(readVersion).toHaveBeenCalledOnce()
  expect(sync).not.toHaveBeenCalled()
})

it('补齐评论后复用同版本回执，不重复下载正文', async () => {
  const { saved, sync, readVersion, resolve } = workingVersions(3)
  const result = await resolve()

  expect(saved).toHaveBeenCalledOnce()
  expect(readVersion).toHaveBeenCalledOnce()

  expect(sync).toHaveBeenCalledExactlyOnceWith(
    'resume',
    expect.objectContaining({
      expectedDocumentRevision: 1,
      projectionReferenceDate: '2026-05-01',
      documentHash: '已保存',
    }),
  )

  expect(result.templateManifest).toBe(source.templateManifest)

  expect(result).toMatchObject({
    versionId: 17,
    documentRevision: 2,
    projectionReferenceDate: '2026-05-01',
    source: { kind: 'current' },
  })
})

it('编辑器已同步同一份正文时，沿用最新修订和日期', async () => {
  const { sync, resolve, readVersion } = workingVersions(2)

  sync.mockResolvedValueOnce(undefined)

  expect(await resolve()).toMatchObject({
    documentRevision: 2,
    projectionReferenceDate: '2026-05-02',
  })

  expect(readVersion).toHaveBeenCalledTimes(2)
  expect(sync).toHaveBeenCalledOnce()
})

it('遇到修订冲突只核对一次最新正文，不再用旧结果补写', async () => {
  const { readVersion, sync, resolve } = workingVersions(4)

  sync.mockResolvedValueOnce(undefined)
  await expect(resolve()).rejects.toThrow('简历内容正在变化')
  expect(readVersion).toHaveBeenCalledTimes(2)
  expect(sync).toHaveBeenCalledOnce()
})

it('不同版本的同步回执不能供当前分享使用', async () => {
  const { sync, resolve } = workingVersions(2)

  sync.mockResolvedValueOnce({
    versionId: 19,
    documentRevision: 2,
    documentHash: '已保存',
  })

  await expect(resolve()).rejects.toThrow('简历内容正在变化')
})
