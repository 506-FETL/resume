// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { expect, it, vi } from 'vitest'
import { CompanyPicker } from '..'
import { INITIAL_FORM_DATA } from '../../add-job/types'
import { validateAddJobForm, buildJobPayload } from '../../add-job/utils'

const fixtures = vi.hoisted(() => ({
  companies: [
    { id: 'a32d08', name: '青山科技' },
    { id: 'b73609', name: '青山科技' },
  ],
  companyHints: { a32d08: '前端工程师', b73609: '设计师' },
  companiesInitialized: true,
  companyOptionsComplete: true,
  loadCompanyHints: vi.fn(),
  loadCompanies: vi.fn(),
  jobs: [],
}))

vi.mock('../../../../store', () => ({
  default: (read: (value: typeof fixtures) => unknown) => read(fixtures),
}))

vi.mock('@/hooks/rendering/use-reduced-motion', () => ({
  useReducedMotion: () => true,
}))

function Form() {
  const [data, setData] = useState({
    ...INITIAL_FORM_DATA,
    position: '项目经理',
  })

  return (
    <>
      <CompanyPicker
        id='company'
        value={data.tracker_company_id}
        name={data.company}
        allowCreate
        confirmed={data.companyConfirmed}
        onChange={(id, name, confirmed) =>
          setData({
            ...data,
            tracker_company_id: id,
            company: name,
            companyConfirmed: confirmed,
          })
        }
      />
      <output>{data.tracker_company_id ?? '无关联'}</output>
    </>
  )
}

it('搜索与新建共用一个公司输入框，选中同名公司时保留对应记录', async () => {
  const user = userEvent.setup()

  render(<Form />)

  const input = screen.getByRole('combobox')

  expect(screen.queryByRole('textbox')).toBeNull()
  await user.type(input, '青山科技')
  expect(await screen.findByRole('option', { name: /前端工程师/ })).toBeTruthy()
  await user.click(screen.getByRole('option', { name: /设计师/ }))
  expect(screen.getByText('b73609')).toBeTruthy()
  expect(screen.getByText(/已选中/)).toBeTruthy()
  await user.clear(input)
  await user.type(input, '青山科技')
  await user.click(await screen.findByRole('option', { name: /新建同名公司/ }))
  expect(screen.getByText(/将新建/)).toBeTruthy()
  expect(screen.getByText('无关联')).toBeTruthy()
})

it('输入或识别出的名称必须确认，明确新建后不关联同名公司', () => {
  const draft = {
    ...INITIAL_FORM_DATA,
    company: '青山科技',
    position: '项目经理',
  }

  expect(validateAddJobForm(draft)).toBe(false)

  const selected = { ...draft, companyConfirmed: true }

  expect(validateAddJobForm(selected)).toBe(true)
  expect(buildJobPayload(selected).tracker_company_id).toBeNull()

  expect(
    buildJobPayload({ ...selected, tracker_company_id: 'a32d08' })
      .tracker_company_id,
  ).toBe('a32d08')
})

it('键盘可新建，编辑已选名称会取消确认，失焦保留输入', async () => {
  const user = userEvent.setup()

  render(<Form />)

  const input = screen.getByRole('combobox')

  await user.type(input, '新公司')
  await user.keyboard('{ArrowDown}{Enter}')
  expect(screen.getByText(/将新建/)).toBeTruthy()
  await user.type(input, '一')
  await user.tab()
  expect(input).toHaveValue('新公司一')
  expect(screen.getByText(/请选择已有公司/)).toBeTruthy()
})

it('用键盘主动搜索品牌，回焦后可选中公司和标志', async ({ onTestFinished }) => {
  const user = userEvent.setup()
  const onChange = vi.fn()

  const search = vi
    .fn()
    .mockResolvedValue(
      Response.json([{ name: '云杉', domain: 'spruce.example' }]),
    )

  vi.stubEnv('VITE_BRANDFETCH_CLIENT_ID', 'tracker-test')
  vi.stubGlobal('fetch', search)

  onTestFinished(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  render(
    <>
      <CompanyPicker
        id='company'
        compact
        allowCreate
        value={null}
        name='云杉'
        onChange={onChange}
      />
      <button>下一项</button>
    </>,
  )

  const input = screen.getByRole('combobox')

  await user.click(input)
  await user.tab()

  expect(
    screen.getByRole('button', { name: '用公司名搜索 Brandfetch' }),
  ).toHaveFocus()

  await user.tab({ shift: true })
  expect(input).toHaveFocus()
  await user.tab()
  await user.tab()
  expect(screen.getByRole('button', { name: '下一项' })).toHaveFocus()
  await user.click(input)
  await user.tab()
  expect(search).not.toHaveBeenCalled()
  await user.keyboard('{Enter}')

  expect(
    await screen.findByRole('option', { name: /spruce.example/ }),
  ).toBeVisible()

  expect(search).toHaveBeenCalledTimes(1)
  expect(input).toHaveFocus()
  await user.keyboard('{ArrowDown}{Enter}')

  expect(onChange).toHaveBeenCalledExactlyOnceWith(
    null,
    '云杉',
    true,
    'domain:spruce.example',
  )
})
