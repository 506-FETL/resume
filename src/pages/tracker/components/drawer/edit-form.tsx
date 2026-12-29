import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { useShallow } from 'zustand/react/shallow'
import { Button } from '@/components/ui/button'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { readReferralPosition } from '@/modules/tracker/adapters/job-options'
import { COMMON_CITIES, COMMON_POSITIONS } from '../../const'
import { isTrackerAccountScopeError } from '@/modules/tracker/store/account-scope'
import useTrackerStore, { getTrackerConflictAction } from '../../store'
import { getTrackerErrorMessage } from '@/modules/tracker/contracts/errors'
import { TrackerCombobox } from './tracker-combobox'
import { CompanyPicker } from './company-picker'

function parseSalaryRange(salary: string): { min: string; max: string } {
  if (!salary) return { min: '', max: '' }

  const nums = salary.match(/\d+/g)

  if (!nums) return { min: '', max: '' }

  return { min: nums[0] || '', max: nums[1] || '' }
}

interface DrawerEditFormProps {
  onSaved: () => void
  onCancel: () => void
}

export default function DrawerEditForm({
  onSaved,
  onCancel,
}: DrawerEditFormProps) {
  const { selectedJob, saveJobFields, referralSource } = useTrackerStore(
    useShallow((state) => ({
      selectedJob: state.selectedJob,
      saveJobFields: state.saveJobFields,
      referralSource: state.jobs.find(
        (job) => job.id === state.selectedJob?.referred_from_job_id,
      ),
    })),
  )

  const referralId = selectedJob?.referred_from_job_id
  const owner = selectedJob?.user_id
  const [remotePosition, setRemotePosition] = useState('')

  useEffect(() => {
    setRemotePosition('')

    if (!referralId || !owner || referralSource) return

    let active = true

    readReferralPosition(owner, referralId).then((position) => {
      if (active && position) setRemotePosition(position)
    })

    return () => {
      active = false
    }
  }, [referralId, owner, referralSource])

  const [saving, setSaving] = useState(false)

  const [original] = useState(selectedJob)
  const parsedSalary = parseSalaryRange(original?.salary || '')

  const [initial] = useState({
    tracker_company_id: original?.tracker_company_id ?? null,
    recruitment_batch: original?.recruitment_batch ?? '',
    position: original?.position || '',
    location: original?.location || '',
    salaryMin: parsedSalary.min,
    salaryMax: parsedSalary.max,
    job_url: original?.job_url || '',
    jd_text: original?.jd_text || '',
    source: original?.source || '',
  })

  const [formData, setFormData] = useState(initial)

  const handleChange = (field: string, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }))
  }

  const handleSubmit = async () => {
    if (
      !original ||
      selectedJob?.id !== original.id ||
      !formData.tracker_company_id ||
      !formData.position.trim()
    )
      return

    setSaving(true)

    try {
      // 只提交编辑过的字段，避免联动改写原先的薪资格式、空值或其他端刚保存的资料。
      const patch = {
        ...(formData.tracker_company_id !== initial.tracker_company_id && {
          tracker_company_id: formData.tracker_company_id,
        }),
        ...(formData.recruitment_batch !== initial.recruitment_batch && {
          recruitment_batch: formData.recruitment_batch.trim() || null,
        }),
        ...(formData.position !== initial.position && {
          position: formData.position,
        }),
        ...(formData.location !== initial.location && {
          location: formData.location,
        }),
        ...((formData.salaryMin !== initial.salaryMin ||
          formData.salaryMax !== initial.salaryMax) && {
          salary:
            formData.salaryMin && formData.salaryMax
              ? `${formData.salaryMin}K-${formData.salaryMax}K`
              : formData.salaryMin
                ? `${formData.salaryMin}K`
                : null,
        }),
        ...(formData.job_url !== initial.job_url && {
          job_url: formData.job_url || null,
        }),
        ...(formData.jd_text !== initial.jd_text && {
          jd_text: formData.jd_text.trim() || null,
        }),
        ...(formData.source !== initial.source && {
          source: formData.source.trim() || null,
        }),
      }

      await saveJobFields(original.id, patch, original)

      onSaved()
    } catch (error) {
      if (isTrackerAccountScopeError(error)) return

      console.error('Failed to update job:', error)

      toast.error('更新失败', {
        description: getTrackerErrorMessage(error),
        action: getTrackerConflictAction(error, onCancel),
      })
    } finally {
      setSaving(false)
    }
  }

  const isActionDisabled = saving || !selectedJob

  return (
    <div className='flex flex-col gap-4'>
      <FieldGroup className='gap-3'>
        <Field>
          <FieldLabel htmlFor='company'>公司名称</FieldLabel>
          <CompanyPicker
            id='company'
            value={formData.tracker_company_id}
            onChange={(id) =>
              setFormData((current) => ({ ...current, tracker_company_id: id }))
            }
            disabled={saving}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor='edit-recruitment-batch'>
            招聘批次（选填）
          </FieldLabel>
          <Input
            id='edit-recruitment-batch'
            value={formData.recruitment_batch}
            onChange={(event) =>
              handleChange('recruitment_batch', event.target.value)
            }
          />
        </Field>
        {selectedJob?.referred_from_job_id && (
          <p className='text-xs text-muted-foreground'>
            来自「{referralSource?.position || remotePosition || '原岗位'}
            」的转岗 / 推荐。
          </p>
        )}

        <Field>
          <FieldLabel htmlFor='position'>职位名称</FieldLabel>
          <TrackerCombobox
            id='position'
            value={formData.position}
            onChange={(value) => handleChange('position', value)}
            options={COMMON_POSITIONS}
            placeholder='搜索或输入职位名称'
          />
        </Field>

        <Field>
          <FieldLabel htmlFor='location'>工作地点</FieldLabel>
          <TrackerCombobox
            id='location'
            value={formData.location}
            onChange={(value) => handleChange('location', value)}
            options={COMMON_CITIES}
            placeholder='搜索或输入地点'
          />
        </Field>

        <Field>
          <FieldLabel htmlFor='salary-min'>薪资范围</FieldLabel>
          <div className='flex items-center gap-2'>
            <Input
              id='salary-min'
              type='number'
              placeholder='最低'
              value={formData.salaryMin}
              onChange={(e) => handleChange('salaryMin', e.target.value)}
            />
            <span className='text-sm text-muted-foreground shrink-0'>K ~</span>
            <Input
              id='salary-max'
              type='number'
              placeholder='最高'
              value={formData.salaryMax}
              onChange={(e) => handleChange('salaryMax', e.target.value)}
            />
            <span className='text-sm text-muted-foreground shrink-0'>K</span>
          </div>
        </Field>

        <Field>
          <FieldLabel htmlFor='job-url'>JD 链接</FieldLabel>
          <Input
            id='job-url'
            placeholder='https://...'
            value={formData.job_url}
            onChange={(e) => handleChange('job_url', e.target.value)}
          />
        </Field>

        <Field>
          <FieldLabel htmlFor='edit-job-source'>岗位来源</FieldLabel>
          <Input
            id='edit-job-source'
            value={formData.source}
            onChange={(event) => handleChange('source', event.target.value)}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor='edit-job-jd'>JD 原文</FieldLabel>
          <Textarea
            id='edit-job-jd'
            maxLength={30000}
            value={formData.jd_text}
            onChange={(event) => handleChange('jd_text', event.target.value)}
          />
        </Field>
      </FieldGroup>

      <div className='flex flex-col-reverse gap-2 pt-2 sm:flex-row'>
        <Button
          className='flex-1'
          onClick={() => handleSubmit()}
          disabled={isActionDisabled}
        >
          保存
        </Button>
        <Button
          variant='outline'
          className='flex-1'
          onClick={onCancel}
          disabled={isActionDisabled}
        >
          取消
        </Button>
      </div>
    </div>
  )
}
