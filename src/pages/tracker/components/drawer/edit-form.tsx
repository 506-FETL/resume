import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { toast } from 'sonner'
import { useShallow } from 'zustand/react/shallow'
import { Button } from '@/components/ui/button'
import { Field, FieldSet, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { readReferralPosition } from '@/modules/tracker/adapters/job-options'
import { COMMON_CITIES, COMMON_POSITIONS } from '../../const'
import useTrackerStore, { getTrackerConflictAction } from '../../store'
import { getTrackerErrorMessage } from '@/modules/tracker/contracts/errors'
import { TrackerCombobox } from './tracker-combobox'
import { CompanyPicker } from './company-picker'
import { formatSalaryRange, parseSalaryRange, salaryRangeError } from './salary'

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
      referralSource: state.findJob(state.selectedJob?.referred_from_job_id),
    })),
  )

  const referralId = selectedJob?.referred_from_job_id
  const owner = selectedJob?.user_id

  const referral = useQuery({
    queryKey: ['tracker-referral', owner, referralId],
    queryFn: () => readReferralPosition(owner!, referralId!),
    enabled: !!referralId && !!owner && !referralSource,
  })

  const [saving, setSaving] = useState(false)

  const [initial] = useState(() => ({
    id: selectedJob?.id,
    company: selectedJob?.company ?? '',
    tracker_company_id: selectedJob?.tracker_company_id ?? null,
    recruitment_batch: selectedJob?.recruitment_batch ?? '',
    position: selectedJob?.position ?? '',
    location: selectedJob?.location ?? '',
    ...parseSalaryRange(selectedJob?.salary),
    job_url: selectedJob?.job_url ?? '',
    jd_text: selectedJob?.jd_text ?? '',
    source: selectedJob?.source ?? '',
  }))

  const [formData, setFormData] = useState(initial)

  const handleChange = (field: string, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }))
  }

  const companyId = formData.tracker_company_id

  const canSave =
    !saving &&
    selectedJob?.id === initial.id &&
    !!companyId &&
    !!formData.position.trim()

  const handleSubmit = async () => {
    if (!initial.id || !canSave) return

    const salaryChanged =
      formData.salaryMin !== initial.salaryMin ||
      formData.salaryMax !== initial.salaryMax

    const salaryError = salaryChanged && salaryRangeError(formData)

    if (salaryError) {
      toast.error(salaryError)

      return
    }

    setSaving(true)

    try {
      // 只提交编辑过的字段，避免联动改写原先的薪资格式、空值或其他端刚保存的资料。
      const patch = {
        ...(companyId !== initial.tracker_company_id && {
          tracker_company_id: companyId,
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
        ...(salaryChanged && { salary: formatSalaryRange(formData) }),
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

      await saveJobFields(initial.id, patch)

      onSaved()
    } catch (error) {
      toast.error('更新失败', {
        description: getTrackerErrorMessage(error),
        action: getTrackerConflictAction(error, onCancel),
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className='flex flex-col gap-4'>
      <FieldSet disabled={saving} className='min-w-0 gap-3'>
        <Field>
          <FieldLabel htmlFor='company'>公司名称</FieldLabel>
          <CompanyPicker
            id='company'
            value={formData.tracker_company_id}
            name={formData.company}
            onChange={(id, company) =>
              setFormData((current) => ({
                ...current,
                tracker_company_id: id,
                company,
              }))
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
            来自「{referralSource?.position || referral.data || '原岗位'}
            」的转岗 / 推荐。
            {referral.isError && !referralSource && (
              <Button
                variant='link'
                size='sm'
                disabled={referral.isFetching}
                onClick={() => referral.refetch()}
              >
                重试读取原岗位
              </Button>
            )}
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
              step='any'
              placeholder='最低'
              value={formData.salaryMin}
              onChange={(e) => handleChange('salaryMin', e.target.value)}
            />
            <span className='text-sm text-muted-foreground shrink-0'>K ~</span>
            <Input
              id='salary-max'
              aria-label='最高薪资'
              type='number'
              step='any'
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
      </FieldSet>

      <div className='flex flex-col-reverse gap-2 pt-2 sm:flex-row'>
        <Button className='flex-1' onClick={handleSubmit} disabled={!canSave}>
          {saving ? '保存中…' : '保存'}
        </Button>
        <Button
          variant='outline'
          className='flex-1'
          onClick={onCancel}
          disabled={saving}
        >
          取消
        </Button>
      </div>
    </div>
  )
}
