import { it, expect } from 'vitest'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import { jobDetailKey } from '../../application/queries/job-query'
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

it('描述延后读取，失败后可重试，必须核对绑定简历', async () => {
  result(job)

  const context = await readJobContext(id, new AbortController().signal, false)

  expect(db.select.mock.calls[0][0]).not.toContain('jd_text')
  reject('offline')
  await expect(readJobContextDescription(context)).rejects.toThrow('offline')
  reject('missing', { code: 'PGRST116' })
  await expect(readJobContextDescription(context)).rejects.toThrow('重试')
  result({ jd_text: '原文' })

  await expect(readJobContextDescription(context)).resolves.toBe('原文')
  expect(resolveRequest).toHaveBeenCalledTimes(4)
  expect(db.eq).toHaveBeenLastCalledWith('resume_id', id)
})

it('用一条岗位更新完成绑定并读回简历名称，不依赖已下线的字段 RPC', async () => {
  const key = jobDetailKey('owner', id)
  const other = jobDetailKey('owner', 'other')

  client.setQueryData(key, { resume_id: null })
  client.setQueryData(other, { resume_id: 'other-resume' })
  result(job)

  expect(await bindJobResume(id, id, null)).toMatchObject({
    resumeId: id,
    resumeName: '原始',
  })

  expect(resolveRequest).toHaveBeenCalledOnce()
  expect(db.from).toHaveBeenCalledExactlyOnceWith('company')
  expect(db.update).toHaveBeenCalledExactlyOnceWith({ resume_id: id })
  expect(db.eq).toHaveBeenCalledWith('id', id)
  expect(db.eq).toHaveBeenCalledWith('user_id', 'owner')
  expect(db.is).toHaveBeenCalledWith('resume_id', null)
  expect(db.rpc).not.toHaveBeenCalled()
  expect(notify).toHaveBeenCalledWith('owner')
  expect(client.getQueryData(key)).toBeUndefined()
  expect(client.getQueryData(other)).toEqual({ resume_id: 'other-resume' })
  client.clear()
})

it('原绑定已变化时拒绝覆盖，不发第二次查询或变更通知', async () => {
  reject('missing', { code: 'PGRST116' })
  await expect(bindJobResume(id, id, 'old')).rejects.toThrow('已更换')
  expect(db.eq).toHaveBeenCalledWith('resume_id', 'old')
  expect(resolveRequest).toHaveBeenCalledOnce()
  expect(notify).not.toHaveBeenCalled()
})

it('岗位关联的权限状态优先于不稳定的响应消息', async () => {
  const resumeId = crypto.randomUUID()

  resolveRequest.mockResolvedValueOnce({
    status: 403,
    error: { message: 'network gateway' },
  })

  await expect(bindJobResume(id, resumeId, null)).rejects.toMatchObject({
    reason: 'forbidden',
  })

  expect(notify).not.toHaveBeenCalled()
})
