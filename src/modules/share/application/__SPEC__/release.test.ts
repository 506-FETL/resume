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

  const sync = vi.fn(async () => {})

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

it('校准逐轮使用最新版本号和日期，保留唯一一次读取的保存快照', async () => {
  const { saved, sync, resolve } = workingVersions(3)
  const result = await resolve()

  expect(saved).toHaveBeenCalledOnce()
  expect(sync).toHaveBeenCalledTimes(2)

  for (const attempt of [1, 2]) {
    expect(sync).toHaveBeenNthCalledWith(
      attempt,
      'resume',
      expect.objectContaining({
        expectedDocumentRevision: attempt,
        projectionReferenceDate: '2026-05-0' + attempt,
        documentHash: '已保存',
      }),
    )
  }

  expect(result.templateManifest).toBe(source.templateManifest)

  expect(result).toMatchObject({
    versionId: 17,
    documentRevision: 3,
    projectionReferenceDate: '2026-05-03',
    source: { kind: 'current' },
  })
})

it('连续三轮正文都不一致时停止发布，不执行第三次补同步', async () => {
  const { readVersion, sync, resolve } = workingVersions(4)

  await expect(resolve()).rejects.toThrow('简历内容正在变化')
  expect(readVersion).toHaveBeenCalledTimes(3)
  expect(sync).toHaveBeenCalledTimes(2)
})
