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
  DEFAULT_PROJECT_EXPERIENCE,
  projectExperienceFormSchema,
} from '@/modules/resume/contracts/schema/form/experience/projectExperience'
import { RichTextFieldEditor } from '@/pages/resume/editor/components/forms/shared/rich-text-field-editor'
import useResumeStore from '@/modules/resume/store/form'
import { useResumeFieldForm } from '../hooks/use-resume-field-form'
import { ResumeFieldFormSection } from '../shared/resume-field-form-section'

function ProjectExperienceForm({ className }: { className?: string }) {
  const [projectExperience] = useState(
    () => useResumeStore.getState().project_experience,
  )

  const jobIntentText = useResumeStore((state) => state.job_intent.jobIntent)

  const storeFormData = useMemo(
    () => ({
      items: projectExperience.items || DEFAULT_PROJECT_EXPERIENCE.items,
    }),
    [projectExperience.items],
  )

  const { form, fields, remove, move, onAddItem, sync } = useResumeFieldForm({
    fieldName: 'project_experience',
    schema: projectExperienceFormSchema,
    storeFormData,
    arrayFieldName: 'items',
    defaultItem: DEFAULT_PROJECT_EXPERIENCE.items![0],
  })

  return (
    <ResumeFieldFormSection
      section='project_experience'
      nameFields={['projectName', 'participantRole', 'projectDuration']}
      sync={sync}
      form={form}
      fields={fields}
      remove={remove}
      move={move}
      onAddItem={onAddItem}
      formId='project-experience-form'
      title='项目经验'
      addLabel='添加项目经验'
      className={className}
      renderItem={(index) => (
        <>
          <section className='grid grid-cols-[3fr_2fr] gap-x-3 gap-y-4 [&>*]:min-w-0'>
            <FormField
              name={`items.${index}.projectName`}
              control={form.control}
              render={({ field }) => (
                <FormItem>
                  <FormLabel>项目名称</FormLabel>
                  <FormControl>
                    <Input placeholder='请输入项目名称' {...field} />
                  </FormControl>
                </FormItem>
              )}
            />

            <FormField
              name={`items.${index}.participantRole`}
              control={form.control}
              render={({ field }) => (
                <FormItem>
                  <FormLabel>参与角色</FormLabel>
                  <FormControl>
                    <Input placeholder='请输入参与角色' {...field} />
                  </FormControl>
                </FormItem>
              )}
            />

            <FormField
              name={`items.${index}.projectDuration`}
              control={form.control}
              render={({ field }) => (
                <ExperienceDates
                  label='项目时间'
                  value={field.value}
                  onChange={field.onChange}
                  allowFutureEnd={false}
                />
              )}
            />
          </section>

          <FormField
            name={`items.${index}.projectInfo`}
            control={form.control}
            render={({ field }) => (
              <FormItem>
                <FormLabel>项目经验描述</FormLabel>
                <FormControl>
                  <RichTextFieldEditor
                    sectionKey='project_experience'
                    entryId={fields[index]?.entryId}
                    relativePath={`items.${index}.projectInfo`}
                    value={field.value || ''}
                    onChange={field.onChange}
                    fieldContext={{
                      sectionKey: 'project_experience',
                      fieldLabel: '项目描述',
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

export default ProjectExperienceForm
