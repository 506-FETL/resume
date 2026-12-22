// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useForm } from 'react-hook-form'
import { expect, it } from 'vitest'
import {
  Field,
  FieldGroup,
  FieldSeparator,
  FieldDescription,
  FieldContent,
  FieldLabel,
  FieldLegend,
  FieldSet,
  FieldTitle,
  FieldError,
} from '../field'
import {
  Form,
  FormItem,
  FormLabel,
  FormControl,
  FormDescription,
  FormMessage,
  FormField,
  FormFeedbackProvider,
} from '../form'

function NameForm() {
  const form = useForm({ defaultValues: { name: '' }, mode: 'onChange' })

  return (
    <Form {...form}>
      <FormFeedbackProvider
        value={{ name: { severity: 'suggestion', message: '可填写常用名' } }}
      >
        <FormField
          control={form.control}
          name='name'
          rules={{ minLength: { value: 2, message: '至少两个字' } }}
          render={({ field }) => (
            <FormItem>
              <FormLabel>姓名</FormLabel>
              <FormControl>
                <input {...field} />
              </FormControl>
              <FormDescription>个人信息</FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />
      </FormFeedbackProvider>
    </Form>
  )
}

it('字段建议和错误同时关联输入控件，修正后只撤销校验错误', async () => {
  render(<NameForm />)

  const input = screen.getByRole('textbox', { name: /姓名/ })

  expect(screen.getByRole('group')).toHaveAccessibleDescription('可填写常用名')
  expect(input).toHaveAccessibleDescription('个人信息 可填写常用名')
  fireEvent.change(input, { target: { value: '李' } })
  await screen.findByText('至少两个字')
  expect(input).toHaveAttribute('aria-invalid', 'true')
  expect(input).toHaveAccessibleDescription('个人信息 至少两个字 可填写常用名')
  fireEvent.change(input, { target: { value: '李明' } })
  await waitFor(() => expect(input).toHaveAttribute('aria-invalid', 'false'))
  expect(input).toHaveAccessibleDescription('个人信息 可填写常用名')
  expect(screen.queryByText('至少两个字')).toBeNull()
})

it('字段组保留标题、说明和标签关联，重复错误只读一次，自定义消息优先', () => {
  const required = { message: '请填写姓名' }

  const { rerender } = render(
    <FieldSet>
      <FieldLegend>基本信息</FieldLegend>
      <FieldGroup>
        <Field orientation='horizontal'>
          <FieldContent>
            <FieldLabel htmlFor='fullname'>
              <FieldTitle>姓名</FieldTitle>
            </FieldLabel>
            <FieldDescription>与证件一致</FieldDescription>
            <input id='fullname' />
            <FieldError
              errors={[
                required,
                undefined,
                required,
                { message: '不能包含数字' },
              ]}
            />
          </FieldContent>
        </Field>
        <FieldSeparator>其他信息</FieldSeparator>
      </FieldGroup>
    </FieldSet>,
  )

  expect(screen.getByRole('group', { name: '基本信息' })).toContainElement(
    screen.getByLabelText('姓名'),
  )

  expect(
    screen.getAllByRole('listitem').map((item) => item.textContent),
  ).toEqual(['请填写姓名', '不能包含数字'])

  rerender(<FieldError errors={[required, required]} />)
  expect(screen.getByRole('alert')).toHaveTextContent('请填写姓名')
  expect(screen.queryByRole('list')).toBeNull()
  rerender(<FieldError errors={[required]}>正在复核</FieldError>)
  expect(screen.getByRole('alert')).toHaveTextContent('正在复核')
  rerender(<FieldError />)
  expect(screen.queryByRole('alert')).toBeNull()
})
