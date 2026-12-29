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
  campusExperienceFormSchema,
  DEFAULT_CAMPUS_EXPERIENCE,
} from '@/modules/resume/contracts/schema/form/experience/campusExperience'
import { RichTextFieldEditor } from '@/pages/resume/editor/components/forms/shared/rich-text-field-editor'
import useResumeStore from '@/modules/resume/store/form'
import { useResumeFieldForm } from '../hooks/use-resume-field-form'
import { ResumeFieldFormSection } from '../shared/resume-field-form-section'

function CampusExperienceForm({ className }: { className?: string }) {
  const [campusExperience] = useState(
    () => useResumeStore.getState().campus_experience,
  )

  const jobIntentText = useResumeStore((state) => state.job_intent.jobIntent)

  const storeFormData = useMemo(
    () => ({
      items: campusExperience.items || DEFAULT_CAMPUS_EXPERIENCE.items,
    }),
    [campusExperience.items],
  )

  const { form, fields, remove, move, onAddItem, sync } = useResumeFieldForm({
    fieldName: 'campus_experience',
    schema: campusExperienceFormSchema,
    storeFormData,
    arrayFieldName: 'items',
    defaultItem: DEFAULT_CAMPUS_EXPERIENCE.items![0],
  })

  return (
    <ResumeFieldFormSection
      section='campus_experience'
      nameFields={['experienceName', 'role', 'duration']}
      sync={sync}
      form={form}
      fields={fields}
      remove={remove}
      move={move}
      onAddItem={onAddItem}
      formId='campus-experience-form'
      title='校园经历'
      addLabel='添加校园经历'
      className={className}
      renderItem={(index) => (
        <>
          <section className='grid grid-cols-[3fr_2fr] gap-x-3 gap-y-4 [&>*]:min-w-0'>
            <FormField
              name={`items.${index}.experienceName`}
              control={form.control}
              render={({ field }) => (
                <FormItem>
                  <FormLabel>经历名称</FormLabel>
                  <FormControl>
                    <Input placeholder='请输入经历名称' {...field} />
                  </FormControl>
                </FormItem>
              )}
            />

            <FormField
              name={`items.${index}.role`}
              control={form.control}
              render={({ field }) => (
                <FormItem>
                  <FormLabel>角色</FormLabel>
                  <FormControl>
                    <Input placeholder='请输入角色' {...field} />
                  </FormControl>
                </FormItem>
              )}
            />

            <FormField
              name={`items.${index}.duration`}
              control={form.control}
              render={({ field }) => (
                <ExperienceDates
                  label='时间'
                  value={field.value}
                  onChange={field.onChange}
                  allowFutureEnd={true}
                />
              )}
            />
          </section>

          <FormField
            name={`items.${index}.campusInfo`}
            control={form.control}
            render={({ field }) => (
              <FormItem>
                <FormLabel>校园经历描述</FormLabel>
                <FormControl>
                  <RichTextFieldEditor
                    sectionKey='campus_experience'
                    entryId={fields[index]?.entryId}
                    relativePath={`items.${index}.campusInfo`}
                    value={field.value || ''}
                    onChange={field.onChange}
                    fieldContext={{
                      sectionKey: 'campus_experience',
                      fieldLabel: '校园经历',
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

export default CampusExperienceForm
