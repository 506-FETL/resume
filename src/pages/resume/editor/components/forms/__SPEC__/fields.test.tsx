// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { toast } from 'sonner'
import { beforeEach, expect, test, vi } from 'vitest'
import { PRESET_CERTIFICATES } from '@/modules/resume/contracts/schema/form/qualifications/honorsCertificates'
import { PRESET_HOBBIES } from '@/modules/resume/contracts/schema/form/qualifications/hobbies'
import { PRESET_SKILLS } from '@/modules/resume/contracts/schema/form/qualifications/skillSpecialty'
import Skills from '../skill-specialty'
import Hobbies from '../hobbies'
import Certificates from '../honors-certificates'
import Intent from '../job-intent'
import Application from '../application-info'
import Work from '../work-experience'
import Projects from '../project-experience'
import Campus from '../campus-experience'
import Education from '../edu-background'
import Internships from '../internship-experience'
import Basic from '../basic-resume'

vi.mock('sonner', () => ({ toast: { warning: vi.fn(), error: vi.fn() } }))
vi.mock('../shared/resume-form-sync', () => ({ ResumeFormSync: () => null }))

vi.mock('../shared/rich-text-field-editor', () => ({
  RichTextFieldEditor: () => null,
}))

vi.mock('@/hooks/rendering/use-reduced-motion', () => ({
  useReducedMotion: () => true,
}))

vi.mock('@/modules/resume/store/form', async () => {
  const [
    { DEFAULT_BASICS },
    { DEFAULT_JOB_INTENT },
    { DEFAULT_APPLICATION_INFO },
  ] = await Promise.all([
    import('@/modules/resume/contracts/schema/form/identity/basic'),
    import('@/modules/resume/contracts/schema/form/identity/jobIntent'),
    import('@/modules/resume/contracts/schema/form/identity/applicationInfo'),
  ])

  const data = {
    basics: DEFAULT_BASICS,
    job_intent: DEFAULT_JOB_INTENT,
    application_info: DEFAULT_APPLICATION_INFO,
    hobbies: {},
    honors_certificates: {},
    skill_specialty: {},
    work_experience: { items: [] },
    internship_experience: { items: [] },
    edu_background: { items: [] },
    project_experience: { items: [] },
    campus_experience: { items: [] },
  }

  return {
    default: Object.assign(
      (select: (s: typeof data) => unknown) => select(data),
      { getState: () => data },
    ),
  }
})

const button = (name: string) => screen.getByRole('button', { name })

const change = (field: HTMLElement, value: string) =>
  fireEvent.change(field, { target: { value } })

beforeEach(() => {
  vi.clearAllMocks()
})

test.each([
  { Form: Skills, type: '技能', preset: PRESET_SKILLS[0] },
  { Form: Certificates, type: '证书', preset: PRESET_CERTIFICATES[0] },
  { Form: Hobbies, type: '爱好', preset: PRESET_HOBBIES[0] },
])(
  '$type 支持预设切换、自定义去重、隐藏和删除',
  async ({ Form, type, preset }) => {
    render(<Form />)
    fireEvent.click(button(preset))
    expect(button('隐藏' + type + ' ' + preset)).toBeEnabled()
    fireEvent.click(button(preset))

    const field = screen.getByLabelText(type + '名称')
    const enter = () => fireEvent.keyDown(field, { key: 'Enter' })

    change(field, '  ')
    enter()
    expect(toast.warning).toHaveBeenCalledOnce()
    change(field, '  示例条目  ')
    enter()
    expect(field).toHaveValue('')
    change(field, '示例条目')
    fireEvent.click(button('添加' + type))
    expect(toast.error).toHaveBeenCalledOnce()
    fireEvent.click(button('隐藏' + type + ' 示例条目'))
    fireEvent.click(button('显示' + type + ' 示例条目'))
    fireEvent.click(button('删除' + type + ' 示例条目'))

    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: '删除' + type + ' 示例条目' }),
      ).toBeNull(),
    )
  },
)

test.each([
  { Form: Education, title: '教育背景', label: '学校' },
  { Form: Campus, title: '校园经历', label: '经历名称' },
  { Form: Work, title: '工作经历', label: '公司名称' },
  { Form: Internships, title: '实习经验', label: '公司名称' },
  { Form: Projects, title: '项目经验', label: '项目名称' },
])(
  '$title 新增时聚焦首字段，第二条有独立的输入和可见性',
  async ({ Form, title, label }) => {
    render(<Form />)
    fireEvent.click(button('添加' + title))

    const first = await screen.findByRole('textbox', { name: label })

    expect(first).toHaveFocus()
    expect(first).not.toHaveAttribute('placeholder')
    change(first, '测试经历')
    expect(first).toHaveValue('测试经历')
    fireEvent.click(button('添加' + title))

    const next = screen.getByRole('textbox', { name: label })

    expect(next).not.toHaveValue('测试经历')
    fireEvent.click(button('隐藏' + title))
    expect(button('显示' + title)).toBeEnabled()
    fireEvent.click(button('显示' + title))
    expect(button('隐藏' + title)).toBeEnabled()
  },
)

test('求职意向校验薪资下界并允许用户清空', () => {
  render(<Intent />)

  const field = screen.getByRole('spinbutton', { name: /期望薪资/ })

  change(field, '-1')
  expect(toast.error).toHaveBeenCalledWith('期望薪资不能小于 0')
  change(field, '20')
  expect(field).toHaveValue(20)
  change(field, '')
  expect(field).toHaveValue(null)
})

test('申请信息可独立编辑学校和专业', () => {
  render(<Application />)

  const school = screen.getByRole('textbox', { name: '报考院校' })
  const major = screen.getByRole('textbox', { name: '报考专业' })

  change(school, '示例大学')
  change(major, '信息工程')
  expect(school).toHaveValue('示例大学')
  expect(major).toHaveValue('信息工程')
})

test('新增多条个人资料，删除前一项时后一项仍可编辑', async () => {
  render(<Basic />)
  fireEvent.click(button('更多个人信息'))

  const add = await screen.findByRole('button', { name: '添加自定义字段' })

  fireEvent.click(add)
  fireEvent.click(add)
  change(screen.getAllByRole('textbox', { name: '标签' })[1], '主页')
  change(screen.getAllByRole('textbox', { name: '值' })[1], 'example.org')
  fireEvent.click(button('删除自定义字段 1'))

  await waitFor(() =>
    expect(screen.getByRole('textbox', { name: '标签' })).toHaveValue('主页'),
  )

  expect(screen.getByRole('textbox', { name: '值' })).toHaveValue('example.org')
})
