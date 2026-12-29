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
  DEFAULT_WORK_EXPERIENCE,
  workExperienceFormSchema,
} from '@/modules/resume/contracts/schema/form/experience/workExperience'
import { RichTextFieldEditor } from '@/pages/resume/editor/components/forms/shared/rich-text-field-editor'
import useResumeStore from '@/modules/resume/store/form'
import { useResumeFieldForm } from '../hooks/use-resume-field-form'
import { ResumeFieldFormSection } from '../shared/resume-field-form-section'

function WorkExperienceForm({ className }: { className?: string }) {
  const [workExperience] = useState(
    () => useResumeStore.getState().work_experience,
  )

  const jobIntentText = useResumeStore((state) => state.job_intent.jobIntent)

  const storeFormData = useMemo(
    () => ({
      items: workExperience.items || DEFAULT_WORK_EXPERIENCE.items,
    }),
    [workExperience.items],
  )

  const { form, fields, remove, move, onAddItem, sync } = useResumeFieldForm({
    fieldName: 'work_experience',
    schema: workExperienceFormSchema,
    storeFormData,
    arrayFieldName: 'items',
    defaultItem: DEFAULT_WORK_EXPERIENCE.items![0],
  })

  return (
    <ResumeFieldFormSection
      section='work_experience'
      nameFields={['companyName', 'position', 'workDuration']}
      sync={sync}
      form={form}
      fields={fields}
      remove={remove}
      move={move}
      onAddItem={onAddItem}
      formId='work-experience-form'
      title='工作经历'
      addLabel='添加工作经历'
      className={className}
      renderItem={(index) => (
        <>
          <section className='grid grid-cols-[3fr_2fr] gap-x-3 gap-y-4 [&>*]:min-w-0'>
            <FormField
              name={`items.${index}.companyName`}
              control={form.control}
              render={({ field }) => (
                <FormItem>
                  <FormLabel>公司名称</FormLabel>
                  <FormControl>
                    <Input placeholder='请输入公司名称' {...field} />
                  </FormControl>
                </FormItem>
              )}
            />

            <FormField
              name={`items.${index}.position`}
              control={form.control}
              render={({ field }) => (
                <FormItem>
                  <FormLabel>职位</FormLabel>
                  <FormControl>
                    <Input placeholder='请输入职位' {...field} />
                  </FormControl>
                </FormItem>
              )}
            />

            <FormField
              name={`items.${index}.workDuration`}
              control={form.control}
              render={({ field }) => (
                <ExperienceDates
                  label='工作时间'
                  value={field.value}
                  onChange={field.onChange}
                  allowFutureEnd={true}
                />
              )}
            />
          </section>

          <FormField
            name={`items.${index}.workInfo`}
            control={form.control}
            render={({ field }) => (
              <FormItem>
                <FormLabel>工作描述</FormLabel>
                <FormControl>
                  <RichTextFieldEditor
                    sectionKey='work_experience'
                    entryId={fields[index]?.entryId}
                    relativePath={`items.${index}.workInfo`}
                    value={field.value || ''}
                    onChange={field.onChange}
                    fieldContext={{
                      sectionKey: 'work_experience',
                      fieldLabel: '工作描述',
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

export default WorkExperienceForm
