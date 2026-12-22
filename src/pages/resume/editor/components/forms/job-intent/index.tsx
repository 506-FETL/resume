import { CalendarDays } from 'lucide-react'
import { useState } from 'react'
import type { DateEntry } from '@/modules/resume/contracts/snapshot'
import { zodResolver } from '@hookform/resolvers/zod'
import { REGEXP_ONLY_DIGITS } from 'input-otp'
import { motion } from 'motion/react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { ResumeFormSync } from '../shared/resume-form-sync'
import { SPRING } from '@/lib/motion'
import { jobIntentFormSchema } from '@/modules/resume/contracts/snapshot'
import { cn } from '@/lib/utils'
import useResumeStore from '@/store/resume/form'

const dateEntryOptions: DateEntry[] = [
  '不填',
  '随时到岗',
  '15天内',
  '1个月内',
  '2个月内',
  '3个月内',
  '到岗时间另行商议',
]

function JobIntentForm({ className }: { className?: string }) {
  const reduceMotion = useReducedMotion()
  const [jobIntent] = useState(() => useResumeStore.getState().job_intent)

  const form = useForm({
    resolver: zodResolver(jobIntentFormSchema),
    defaultValues: jobIntent,
    mode: 'onChange',
    reValidateMode: 'onChange',
  })

  return (
    <Form {...form}>
      <ResumeFormSync form={form} section='job_intent' />
      <form id='job-intent-form' className={cn(className)}>
        <motion.div
          layout={!reduceMotion}
          transition={reduceMotion ? { duration: 0 } : SPRING.layout}
          className='grid grid-cols-1 items-start gap-4 @lg/panel:grid-cols-2 @5xl/panel:grid-cols-4 [&>[data-slot=form-item]]:min-w-0'
        >
          <FormField
            control={form.control}
            name='jobIntent'
            render={({ field }) => (
              <FormItem>
                <FormLabel>期望岗位</FormLabel>
                <FormControl>
                  <Input placeholder='例如：前端开发 / 全栈' {...field} />
                </FormControl>
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name='intentionalCity'
            render={({ field }) => (
              <FormItem>
                <FormLabel>意向城市</FormLabel>
                <FormControl>
                  <Input placeholder='例如：上海 / 杭州 / 远程' {...field} />
                </FormControl>
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name='expectedSalary'
            render={({ field }) => (
              <FormItem>
                <FormLabel>期望薪资 (K/月)</FormLabel>
                <FormControl>
                  <Input
                    type='number'
                    min={0}
                    inputMode='numeric'
                    pattern={REGEXP_ONLY_DIGITS}
                    placeholder='例如：20'
                    value={field.value ?? ''}
                    onChange={(e) => {
                      const v = e.target.value

                      if (Number(v) < 0) {
                        toast.error('期望薪资不能小于 0')

                        return
                      }

                      field.onChange(v && Number(v))
                    }}
                  />
                </FormControl>
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name='dateEntry'
            render={({ field }) => (
              <FormItem>
                <FormLabel>到岗时间</FormLabel>
                <Select onValueChange={field.onChange} value={field.value}>
                  <FormControl>
                    <SelectTrigger leadingIcon={<CalendarDays />}>
                      <SelectValue placeholder='不填' />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    <SelectGroup>
                      {dateEntryOptions.map((opt) => (
                        <SelectItem key={opt} value={opt}>
                          {opt}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </FormItem>
            )}
          />
        </motion.div>
      </form>
    </Form>
  )
}

export default JobIntentForm
