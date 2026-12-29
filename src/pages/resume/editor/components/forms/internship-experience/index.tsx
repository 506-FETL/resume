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
  DEFAULT_INTERNSHIP_EXPERIENCE,
  internshipExperienceFormSchema,
} from '@/modules/resume/contracts/schema/form/experience/internshipExperience'
import { RichTextFieldEditor } from '@/pages/resume/editor/components/forms/shared/rich-text-field-editor'
import useResumeStore from '@/modules/resume/store/form'
import { useResumeFieldForm } from '../hooks/use-resume-field-form'
import { ResumeFieldFormSection } from '../shared/resume-field-form-section'

function InternshipExperienceForm({ className }: { className?: string }) {
  const [internshipExperience] = useState(
    () => useResumeStore.getState().internship_experience,
  )

  const jobIntentText = useResumeStore((state) => state.job_intent.jobIntent)

  const storeFormData = useMemo(
    () => ({
      items: internshipExperience.items || DEFAULT_INTERNSHIP_EXPERIENCE.items,
    }),
    [internshipExperience.items],
  )

  const { form, fields, remove, move, onAddItem, sync } = useResumeFieldForm({
    fieldName: 'internship_experience',
    schema: internshipExperienceFormSchema,
    storeFormData,
    arrayFieldName: 'items',
    defaultItem: DEFAULT_INTERNSHIP_EXPERIENCE.items![0],
  })

  return (
    <ResumeFieldFormSection
      section='internship_experience'
      nameFields={['companyName', 'position', 'internshipDuration']}
      sync={sync}
      form={form}
      fields={fields}
      remove={remove}
      move={move}
      onAddItem={onAddItem}
      formId='internship-experience-form'
      title='实习经验'
      addLabel='添加实习经验'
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
              name={`items.${index}.internshipDuration`}
              control={form.control}
              render={({ field }) => (
                <ExperienceDates
                  label='实习时间'
                  value={field.value}
                  onChange={field.onChange}
                  allowFutureEnd={false}
                />
              )}
            />
          </section>

          <FormField
            name={`items.${index}.internshipInfo`}
            control={form.control}
            render={({ field }) => (
              <FormItem>
                <FormLabel>实习描述</FormLabel>
                <FormControl>
                  <RichTextFieldEditor
                    sectionKey='internship_experience'
                    entryId={fields[index]?.entryId}
                    relativePath={`items.${index}.internshipInfo`}
                    value={field.value || ''}
                    onChange={field.onChange}
                    fieldContext={{
                      sectionKey: 'internship_experience',
                      fieldLabel: '实习描述',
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

export default InternshipExperienceForm
