import { it, expect, vi } from 'vitest'
import {
  db,
  notify,
  result,
  reject,
  resolveRequest,
} from '@/lib/transport/supabase/__SPEC__/query-client'
import {
  bindJobResume,
  readJobContext,
  readJobContextDescription,
} from '@/modules/tracker/flows/job-context'

const { subscribe, owns } = vi.hoisted(() => ({
  subscribe: vi.fn(),
  owns: vi.fn(),
}))

vi.mock('@/modules/resume/adapters/supabase/cloud-reads', () => ({
  ownsCloudResume: owns,
}))

vi.mock('@/modules/identity/adapters/account', () => ({
  accountIdentity: { getState: () => ({ userId: 'owner' }), subscribe },
}))

const id = crypto.randomUUID()
const item = { resume_id: id, display_name: '原始', type: 'default' }

const job = {
  id,
  user_id: 'owner',
  company: '单位',
  position: '开发',
  resume_id: id,
  resume: item,
}

it('岗位上下文区分无权限、准备简历不可用、尚未绑定和已知空描述', async () => {
  await expect(readJobContext('x')).rejects.toThrow('地址无效')
  result(null)
  await expect(readJobContext(id)).rejects.toThrow('访问权限')
  result({ ...job, resume: null })
  await expect(readJobContext(id)).rejects.toThrow('简历不可用')
  result({ ...job, resume: null, resume_id: null })

  await expect(
    readJobContextDescription(await readJobContext(id)),
  ).rejects.toThrow('还没有准备')

  result({ ...job, jd_text: null })
  expect(await readJobContextDescription(await readJobContext(id))).toBe('')
})

it('描述延后读取，失败后重试共用同一请求，必须核对绑定简历', async () => {
  result(job)

  const context = await readJobContext(id, new AbortController().signal, false)

  expect(db.select.mock.calls[0][0]).not.toContain('jd_text')
  reject('offline')
  await expect(readJobContextDescription(context)).rejects.toThrow('offline')
  reject('missing', { code: 'PGRST116' })
  await expect(readJobContextDescription(context)).rejects.toThrow('重试')
  result({ jd_text: '原文' })

  expect(
    await Promise.all([
      readJobContextDescription(context),
      readJobContextDescription(context),
    ]),
  ).toEqual(['原文', '原文'])

  expect(resolveRequest).toHaveBeenCalledTimes(4)
  expect(db.eq).toHaveBeenLastCalledWith('resume_id', id)
})

it('关联先校验云端归属，缺行不通知，成功直接读回岗位及简历名称', async () => {
  const deniedId = crypto.randomUUID()

  owns.mockResolvedValueOnce(false)

  await expect(bindJobResume(id, deniedId, () => true, null)).rejects.toThrow(
    '自己的云端简历',
  )

  expect(owns).toHaveBeenCalledWith('owner', deniedId)
  expect(db.from).not.toHaveBeenCalled()
  expect(db.update).not.toHaveBeenCalled()
  expect(notify).not.toHaveBeenCalled()
  owns.mockResolvedValueOnce(true)
  reject('missing', { code: 'PGRST116' })
  result(null)
  await expect(bindJobResume(id, id, () => true, null)).rejects.toThrow('权限')
  expect(notify).not.toHaveBeenCalled()
  owns.mockResolvedValueOnce(true)
  result(job)

  expect(await bindJobResume(id, id, () => true, null)).toMatchObject({
    resumeId: id,
    resumeName: '原始',
  })

  expect(db.eq).toHaveBeenCalledWith('resume.user_id', 'owner')
  expect(notify).toHaveBeenCalledWith('owner', 'jobs')
})

it('岗位关联的权限状态优先于不稳定的响应消息', async () => {
  const resumeId = crypto.randomUUID()

  owns.mockResolvedValueOnce(true)

  resolveRequest.mockResolvedValueOnce({
    status: 403,
    error: { message: 'network gateway' },
  })

  await expect(
    bindJobResume(id, resumeId, () => true, null),
  ).rejects.toMatchObject({
    reason: 'forbidden',
  })

  expect(notify).not.toHaveBeenCalled()
})
