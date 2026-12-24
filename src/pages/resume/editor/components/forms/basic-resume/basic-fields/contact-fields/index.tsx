import type { UseFormReturn } from 'react-hook-form'
import type { BasicFormInput } from '@/modules/resume/contracts/schema/form/identity/basic'
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'

interface ContactFieldsProps {
  form: UseFormReturn<BasicFormInput>
}

export function ContactFields({ form }: ContactFieldsProps) {
  return (
    <>
      <FormField
        control={form.control}
        name='name'
        render={({ field }) => (
          <FormItem>
            <FormLabel>姓名</FormLabel>
            <FormControl>
              <Input autoComplete='name' placeholder='请输入姓名' {...field} />
            </FormControl>
          </FormItem>
        )}
      />
      <FormField
        control={form.control}
        name='phone'
        render={({ field }) => (
          <FormItem>
            <FormLabel>电话</FormLabel>
            <FormControl>
              <Input
                inputMode='tel'
                autoComplete='tel'
                placeholder='手机或固定电话'
                {...field}
              />
            </FormControl>
          </FormItem>
        )}
      />
      <FormField
        control={form.control}
        name='email'
        render={({ field }) => (
          <FormItem>
            <FormLabel>邮箱</FormLabel>
            <FormControl>
              <Input
                inputMode='email'
                autoComplete='email'
                placeholder='you@example.com'
                {...field}
              />
            </FormControl>
          </FormItem>
        )}
      />
    </>
  )
}
