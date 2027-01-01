// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import {
  db,
  reject,
  result,
} from '@/lib/transport/supabase/__SPEC__/query-client'
import store from '@/modules/tracker/store'
import { job } from '@/modules/tracker/store/__SPEC__/jobs'
import { useAddJob } from '../use-add-job'

afterEach(() => store.setState(store.getInitialState(), true))

it('新增岗位未收到回执时保留表单与编号，再新建时使用另一编号', async () => {
  const prependJob = vi.fn()

  store.setState({ prependJob })

  const { result: form } = renderHook(() => useAddJob(true))

  const fill = () =>
    act(() => {
      form.current.handleCompanyChange(null, '青山', true)
      form.current.handleChange('position', '后端')
    })

  const submit = () => act(() => form.current.handleSubmit())

  fill()
  reject('断开连接')
  await submit()

  const { id } = db.rpc.mock.calls[0][1].p_job

  expect(id).toBeTruthy()
  expect(form.current.formData.position).toBe('后端')
  expect(prependJob).not.toHaveBeenCalled()

  result(job(id, { user_id: 'owner', company: '青山', position: '后端' }))
  await submit()
  expect(db.rpc.mock.calls[1][1].p_job.id).toBe(id)
  expect(prependJob).toHaveBeenCalledOnce()

  fill()
  reject('断开连接')
  await submit()
  expect(db.rpc.mock.calls[2][1].p_job.id).not.toBe(id)
})

it('已有公司下重试忽略本次已创建的岗位，其他同批次岗位仍提示重复', async () => {
  const prependJob = vi.fn()

  store.setState({ prependJob })

  const { result: form } = renderHook(() => useAddJob(true))

  act(() => {
    form.current.handleCompanyChange('company', '青山', true)
    form.current.handleChange('position', '后端')
  })

  const submit = () => act(() => form.current.handleSubmit())

  result([])
  reject('断开连接')
  await submit()

  const { id } = db.rpc.mock.calls[0][1].p_job
  const saved = job(id, { user_id: 'owner', company: '青山', position: '后端' })

  result([saved, { ...saved, id: 'previous' }])
  await submit()
  expect(form.current.duplicateId).toBe('previous')
  expect(db.rpc).toHaveBeenCalledOnce()
  act(() => form.current.setDuplicateId(null))

  result([saved])
  result(saved)
  await submit()
  expect(form.current.duplicateId).toBeNull()
  expect(db.rpc.mock.calls[1][1].p_job.id).toBe(id)
  expect(prependJob).toHaveBeenCalledOnce()
})

it('新增岗位时拒绝负数和上下限颠倒的薪资', async () => {
  const { result: form } = renderHook(() => useAddJob(true))

  act(() => {
    form.current.handleCompanyChange(null, '青山', true)
    form.current.handleChange('position', '后端')
    form.current.handleChange('salaryMin', '-1')
  })

  await act(() => form.current.handleSubmit())

  act(() => {
    form.current.handleChange('salaryMin', '16')
    form.current.handleChange('salaryMax', '12')
  })

  await act(() => form.current.handleSubmit())
  expect(db.rpc).not.toHaveBeenCalled()
})
