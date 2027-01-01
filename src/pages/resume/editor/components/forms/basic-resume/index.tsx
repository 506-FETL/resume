import type { RemoteFieldArrayAdapters } from '@/modules/resume/application/document/form-remote-sync'
import { zodResolver } from '@hookform/resolvers/zod'
import { ChevronDown, ContactRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { useMemo, useState } from 'react'
import { useFieldArray, useForm } from 'react-hook-form'
import { Form } from '@/components/ui/form'
import { Separator } from '@/components/ui/separator'
import { ResumeFormSync } from '../shared/resume-form-sync'
import { DURATION } from '@/lib/motion'
import { resumeSchema } from '@/modules/resume/contracts/schema/form'
import { cn } from '@/lib/utils'
import useResumeStore from '@/modules/resume/store/form'
import { ContactFields } from './basic-fields/contact-fields'
import { CustomFields } from './basic-fields/custom-fields'
import { DemographicFields } from './basic-fields/demographic-fields'
import { PersonalFields } from './basic-fields/personal-fields'
import { ResumePhotoField } from './components/resume-photo'

function BasicResumeForm({ className }: { className?: string }) {
  const reduceMotion = useReducedMotion()
  const [basics] = useState(() => useResumeStore.getState().basics)

  const form = useForm({
    resolver: zodResolver(resumeSchema.shape.basics),
    defaultValues: basics,
    mode: 'onChange',
    reValidateMode: 'onChange',
  })

  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: 'customFields',
  })

  const remoteFieldArrays = useMemo<RemoteFieldArrayAdapters>(
    () => ({
      customFields: {
        append: (value, options) =>
          append(value as Parameters<typeof append>[0], options),
        remove,
      },
    }),
    [append, remove],
  )

  return (
    <Form {...form}>
      <ResumeFormSync
        form={form}
        section='basics'
        fieldArrays={remoteFieldArrays}
      />
      <form id='basic-resume-form' className={cn(className)}>
        <div className='grid grid-cols-1 items-start gap-4 @3xl/panel:grid-cols-3 [&>[data-slot=form-item]]:min-w-0'>
          <ContactFields form={form} />
        </div>
        <ResumePhotoField form={form} />
        <Collapsible className='mt-4 border-t pt-2'>
          <CollapsibleTrigger asChild>
            <Button
              type='button'
              variant='ghost'
              data-extra-personal-fields
              className='group w-full justify-between px-0 hover:bg-transparent'
            >
              <span className='flex items-center gap-2'>
                <ContactRound aria-hidden className='text-muted-foreground' />
                更多个人信息
              </span>
              <ChevronDown
                className='text-muted-foreground transition-transform ease-(--ui-motion-enter-ease) group-data-[state=open]:rotate-180'
                style={{
                  transitionDuration: `${reduceMotion ? 0 : DURATION.base}s`,
                }}
              />
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent
            style={reduceMotion ? { animation: 'none' } : undefined}
          >
            <div className='grid grid-cols-1 items-start gap-4 py-3 px-1 @lg/panel:grid-cols-2 @3xl/panel:grid-cols-3 [&>[data-slot=form-item]]:min-w-0'>
              <PersonalFields form={form} />
              <DemographicFields form={form} />
            </div>
            <Separator className='mt-2' />
            <CustomFields
              form={form}
              fields={fields}
              append={append}
              remove={remove}
            />
          </CollapsibleContent>
        </Collapsible>
      </form>
    </Form>
  )
}

export default BasicResumeForm
