// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { workspaceQueryClient } from '@/lib/data/query-client'
import store from '@/modules/tracker/store'
import { job } from '@/modules/tracker/store/__SPEC__/jobs'
import { INITIAL_FORM_DATA } from '../add-job/types'
import { buildJobPayload } from '../add-job/utils'
import DrawerEditForm from '../edit-form'

afterEach(() => store.setState(store.getInitialState(), true))

function edit(salary: string | null) {
  const saveJobFields = vi.fn().mockRejectedValue(Error('请刷新后重试'))
  const onSaved = vi.fn()
  const selectedJob = job('j', { salary })

  store.setState({ selectedJob, saveJobFields })

  render(
    <QueryClientProvider client={workspaceQueryClient}>
      <DrawerEditForm onSaved={onSaved} onCancel={vi.fn()} />
    </QueryClientProvider>,
  )

  return {
    saveJobFields,
    onSaved,
    save: screen.getByRole('button', { name: '保存' }),
  }
}

it.each([
  ['12.5', '18', '12.5K-18K'],
  ['12', '', '12K'],
  ['', '16.5', '≤16.5K'],
  ['', '', null],
])('薪资从新增到编辑保留上下限 %s ～ %s', (salaryMin, salaryMax, salary) => {
  const payload = buildJobPayload({
    ...INITIAL_FORM_DATA,
    salaryMin,
    salaryMax,
  })

  expect(payload.salary).toBe(salary)
  edit(payload.salary)

  expect(screen.getByPlaceholderText('最低')).toHaveValue(
    salaryMin ? Number(salaryMin) : null,
  )

  expect(screen.getByPlaceholderText('最高')).toHaveValue(
    salaryMax ? Number(salaryMax) : null,
  )
})

it('编辑薪资时校验上下限，改正后可以保存', async () => {
  const { saveJobFields, save } = edit('12K-15K')

  expect(screen.getByRole('combobox', { name: '公司名称' })).toHaveValue(
    'Example',
  )

  const max = screen.getByPlaceholderText('最高')

  fireEvent.change(max, { target: { value: '-1' } })
  fireEvent.click(save)
  expect(saveJobFields).not.toHaveBeenCalled()
  fireEvent.change(max, { target: { value: '9' } })
  fireEvent.click(save)
  expect(saveJobFields).not.toHaveBeenCalled()
  fireEvent.change(max, { target: { value: '12.5' } })
  fireEvent.click(save)
  await waitFor(() => expect(save).toBeEnabled())
  expect(saveJobFields).toHaveBeenCalledWith('j', { salary: '12K-12.5K' })
})

it('无职位时不能保存，保存期间禁用输入，写冲突后保留草稿及原薪资格式', async () => {
  const { saveJobFields, onSaved, save } = edit('25k – 35k')
  const position = screen.getByLabelText('职位名称')

  expect(screen.getByPlaceholderText('最高')).toHaveValue(35)
  fireEvent.change(position, { target: { value: '  ' } })
  expect(save).toBeDisabled()
  fireEvent.change(position, { target: { value: '开发' } })
  fireEvent.click(save)
  expect(position).toBeDisabled()
  await waitFor(() => expect(position).toBeEnabled())
  expect(position).toHaveValue('开发')
  expect(onSaved).not.toHaveBeenCalled()
  expect(saveJobFields).toHaveBeenCalledWith('j', { position: '开发' })
})
