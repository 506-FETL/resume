import { GraduationCap } from 'lucide-react'
import {
  type Degree,
  DEFAULT_EDU_BACKGROUND,
  eduBackgroundFormSchema,
} from '@/modules/resume/contracts/schema/form/experience/eduBackground'
import { useMemo, useState } from 'react'
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { ExperienceDates } from '../shared/experience-dates'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { RichTextFieldEditor } from '@/pages/resume/editor/components/forms/shared/rich-text-field-editor'
import useResumeStore from '@/modules/resume/store/form'
import { useResumeFieldForm } from '../hooks/use-resume-field-form'
import { ResumeFieldFormSection } from '../shared/resume-field-form-section'

const degreeOptions: Degree[] = [
  '不填',
  '初中',
  '高中',
  '中专',
  '大专',
  '本科',
  '学士',
  '硕士',
  '博士',
  'MBA',
  'EMBA',
  '其他',
]

function EduBackgroundForm({ className }: { className?: string }) {
  const [eduBackground] = useState(
    () => useResumeStore.getState().edu_background,
  )

  const jobIntentText = useResumeStore((state) => state.job_intent.jobIntent)

  const storeFormData = useMemo(
    () => ({
      items: eduBackground.items || DEFAULT_EDU_BACKGROUND.items,
    }),
    [eduBackground.items],
  )

  const { form, fields, remove, move, onAddItem, sync } = useResumeFieldForm({
    fieldName: 'edu_background',
    schema: eduBackgroundFormSchema,
    storeFormData,
    arrayFieldName: 'items',
    defaultItem: DEFAULT_EDU_BACKGROUND.items![0],
  })

  return (
    <ResumeFieldFormSection
      section='edu_background'
      nameFields={['schoolName', 'professional', 'duration']}
      sync={sync}
      form={form}
      fields={fields}
      remove={remove}
      move={move}
      onAddItem={onAddItem}
      formId='edu-background-form'
      title='教育背景'
      addLabel='添加教育背景'
      className={className}
      renderItem={(index) => (
        <>
          <section className='grid grid-cols-2 gap-x-3 gap-y-4 [&>*]:min-w-0'>
            <FormField
              name={`items.${index}.schoolName`}
              control={form.control}
              render={({ field }) => (
                <FormItem>
                  <FormLabel>学校</FormLabel>
                  <FormControl>
                    <Input placeholder='请输入学校名称' {...field} />
                  </FormControl>
                </FormItem>
              )}
            />

            <FormField
              name={`items.${index}.professional`}
              control={form.control}
              render={({ field }) => (
                <FormItem>
                  <FormLabel>专业</FormLabel>
                  <FormControl>
                    <Input placeholder='请输入所学专业' {...field} />
                  </FormControl>
                </FormItem>
              )}
            />

            <FormField
              name={`items.${index}.duration`}
              control={form.control}
              render={({ field }) => (
                <ExperienceDates
                  label='就读时间'
                  value={field.value}
                  onChange={field.onChange}
                  allowFutureEnd={true}
                />
              )}
            />

            <FormField
              name={`items.${index}.degree`}
              control={form.control}
              render={({ field }) => (
                <FormItem className='col-span-full w-full'>
                  <FormLabel>学历</FormLabel>
                  <FormControl>
                    <Select onValueChange={field.onChange} value={field.value}>
                      <SelectTrigger
                        leadingIcon={<GraduationCap />}
                        className='w-full'
                      >
                        <SelectValue placeholder='请选择学历' />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          {degreeOptions.map((option) => (
                            <SelectItem key={option} value={option}>
                              {option}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </FormControl>
                </FormItem>
              )}
            />
          </section>

          <FormField
            name={`items.${index}.eduInfo`}
            control={form.control}
            render={({ field }) => (
              <FormItem>
                <FormLabel>教育背景描述</FormLabel>
                <FormControl>
                  <RichTextFieldEditor
                    sectionKey='edu_background'
                    entryId={fields[index]?.entryId}
                    relativePath={`items.${index}.eduInfo`}
                    value={field.value || ''}
                    onChange={field.onChange}
                    fieldContext={{
                      sectionKey: 'edu_background',
                      fieldLabel: '教育经历描述',
                      jobIntent: jobIntentText,
                    }}
                  />
                </FormControl>
              </FormItem>
            )}
          />
        </>
      )}
    />
  )
}

export default EduBackgroundForm
