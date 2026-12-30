import type { EditorModel } from '../types'
import { StageSection } from '../stage-section'
import { Spinner } from '@/components/ui/spinner'
import { ChevronDown } from 'lucide-react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { useDelayedBusy } from '@/hooks/timing/use-delayed-busy'
import { Button } from '@/components/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { DURATION, EASE } from '@/lib/motion'
import { COMMON_CITIES, COMMON_POSITIONS } from '../../../../const'
import { TrackerCombobox } from '../../tracker-combobox'
import { CompanyPicker } from '../../company-picker'
import useTrackerStore from '../../../../store'

export function StackedForm({
  model,
  inline = false,
}: {
  model: EditorModel
  inline?: boolean
}) {
  const {
    formData,
    handleChange: onChange,
    handleCompanyChange,
    extracting,
    submitting,
    extract,
    extractError,
  } = model

  const editing = model.mode === 'edit'
  const controls = <StageSection model={model} />
  const reduceMotion = useReducedMotion()
  const busy = useDelayedBusy(extracting)
  const hasText = Boolean(formData.jd_text.trim())

  const sourceJob = useTrackerStore((state) =>
    state.jobs.find((job) => job.id === formData.referred_from_job_id),
  )

  const motionStyle = {
    animationDuration: `${reduceMotion ? 0 : DURATION.base}s`,
    animationTimingFunction: `cubic-bezier(${EASE.out.join(',')})`,
  }

  return (
    <div className='space-y-4 [&_[data-slot=field]]:gap-2'>
      <FieldGroup className='gap-4'>
        <Field>
          <FieldLabel htmlFor='position'>
            职位名称
            <span aria-hidden className='text-destructive'>
              *
            </span>
          </FieldLabel>
          <TrackerCombobox
            id='position'
            placeholder='搜索或输入职位名称'
            value={formData.position}
            onChange={(value) => onChange('position', value)}
            options={COMMON_POSITIONS}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor='company'>
            公司名称
            <span aria-hidden className='text-destructive'>
              *
            </span>
          </FieldLabel>
          <CompanyPicker
            id='company'
            required
            value={formData.tracker_company_id}
            name={formData.company}
            confirmed={formData.companyConfirmed}
            onChange={handleCompanyChange}
            disabled={!editing && Boolean(formData.referred_from_job_id)}
            allowCreate={!editing}
          />
        </Field>
      </FieldGroup>
      {formData.referred_from_job_id && (
        <p className='text-sm wrap-anywhere text-muted-foreground'>
          {editing
            ? `来自「${model.referralPosition || '原职位'}」的转岗或推荐。`
            : `由「${sourceJob?.position ?? '原职位'}」转岗或推荐，原职位的流程将保留。`}
        </p>
      )}
      <Collapsible defaultOpen={!inline}>
        {inline && (
          <CollapsibleTrigger asChild>
            <Button
              variant='ghost'
              type='button'
              className='group w-full justify-between px-0 text-muted-foreground hover:bg-transparent'
            >
              粘贴职位描述
              <ChevronDown
                className='size-4 transition-transform group-data-[state=open]:rotate-180'
                style={{
                  transitionDuration: `${reduceMotion ? 0 : DURATION.fast}s`,
                }}
              />
            </Button>
          </CollapsibleTrigger>
        )}
        <CollapsibleContent className='overflow-hidden' style={motionStyle}>
          <div className='space-y-2 py-1'>
            <Field>
              <FieldLabel
                htmlFor='new-job-jd'
                className={inline ? 'sr-only' : undefined}
              >
                职位描述（选填）
              </FieldLabel>
              <Textarea
                id='new-job-jd'
                className='max-h-64 min-h-24'
                value={formData.jd_text}
                maxLength={30000}
                onChange={(event) => onChange('jd_text', event.target.value)}
                placeholder='粘贴招聘原文，或直接填写'
              />
            </Field>

            <div className='space-y-2'>
              {hasText && (
                <p
                  id='new-job-notice'
                  className='text-xs leading-5 text-muted-foreground'
                >
                  提取时会将职位描述发送到在线识别服务。
                </p>
              )}
              <Button
                type='button'
                variant='outline'
                className='focus-visible:ring-inset'
                aria-busy={extracting}
                aria-describedby={hasText ? 'new-job-notice' : undefined}
                disabled={submitting || extracting || !hasText}
                onClick={extract}
              >
                {busy && <Spinner aria-hidden data-icon='inline-start' />}
                {busy ? '正在提取…' : '提取职位信息'}
              </Button>
              {extractError && (
                <p role='alert' className='text-sm text-destructive'>
                  {extractError}
                </p>
              )}
            </div>
          </div>
        </CollapsibleContent>
      </Collapsible>
      {!inline && controls}
      <Collapsible defaultOpen={editing}>
        <CollapsibleTrigger asChild>
          <Button
            type='button'
            variant='ghost'
            className='group w-full justify-between px-0 text-muted-foreground hover:bg-transparent'
          >
            {inline ? '申请状态与更多信息' : '工作地点、招聘批次等（选填）'}
            <ChevronDown
              className='size-4 transition-transform group-data-[state=open]:rotate-180'
              style={{
                transitionDuration: `${reduceMotion ? 0 : DURATION.fast}s`,
              }}
            />
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent className='overflow-hidden' style={motionStyle}>
          <FieldGroup className='gap-4 pt-3 pb-1'>
            {inline && controls}
            <Field>
              <FieldLabel htmlFor='location'>工作地点</FieldLabel>
              <TrackerCombobox
                id='location'
                placeholder='搜索或输入城市'
                value={formData.location}
                onChange={(value) => onChange('location', value)}
                options={COMMON_CITIES}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor='recruitment-batch'>
                招聘批次（选填）
              </FieldLabel>
              <Input
                id='recruitment-batch'
                value={formData.recruitment_batch}
                onChange={(event) =>
                  onChange('recruitment_batch', event.target.value)
                }
                placeholder='例如 2027 届秋招、研发二部'
              />
            </Field>

            <Field>
              <FieldLabel htmlFor='job-url'>职位链接</FieldLabel>
              <Input
                id='job-url'
                placeholder='https://...'
                value={formData.job_url}
                onChange={(e) => onChange('job_url', e.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor='job-source'>岗位来源</FieldLabel>
              <Input
                id='job-source'
                placeholder='招聘网站、内推等'
                value={formData.source}
                onChange={(e) => onChange('source', e.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor='salary-min'>薪资范围</FieldLabel>
              {formData.salary !== undefined ? (
                <Input
                  id='salary-min'
                  value={formData.salary}
                  onChange={(event) => onChange('salary', event.target.value)}
                />
              ) : (
                <div className='flex items-center gap-2'>
                  <Input
                    id='salary-min'
                    className='min-w-0'
                    type='number'
                    placeholder='最低'
                    value={formData.salaryMin}
                    onChange={(e) => onChange('salaryMin', e.target.value)}
                  />
                  <span className='shrink-0 text-sm text-muted-foreground'>
                    K ~
                  </span>
                  <Input
                    id='salary-max'
                    aria-label='最高薪资'
                    className='min-w-0'
                    type='number'
                    placeholder='最高'
                    value={formData.salaryMax}
                    onChange={(e) => onChange('salaryMax', e.target.value)}
                  />
                  <span className='shrink-0 text-sm text-muted-foreground'>
                    K
                  </span>
                </div>
              )}
            </Field>
          </FieldGroup>
        </CollapsibleContent>
      </Collapsible>
    </div>
  )
}
