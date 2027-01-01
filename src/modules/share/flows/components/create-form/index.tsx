import { useLayoutEffect, useState, type ReactNode } from 'react'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { IncompleteShareCreation } from '@/modules/share/contracts/publication'
import { sharePurposeDefaults } from '@/modules/share/domain/purpose'
import type {
  CreateShareOptions,
  ShareVersionSelection,
} from '@/modules/share/contracts/share.types'
import { dateToExpiryIso } from '@/modules/share/flows/presentation'
import PurposeFields, { PurposePicker } from '../purpose-fields'
import LinkFields from '../link-fields'
import PasswordField from '../password-field'
import VersionSelector from '../version-selector'

interface CreateFormProps {
  formId: string
  open?: boolean
  submitting: boolean
  onSubmittingChange: (submitting: boolean) => void
  resumeId: string | null
  resumeField?: ReactNode
  onCreate: (
    selection: ShareVersionSelection,
    options: CreateShareOptions,
  ) => Promise<boolean>
}

export function CreateForm({
  formId,
  open = true,
  submitting,
  onSubmittingChange,
  resumeId,
  resumeField,
  onCreate,
}: CreateFormProps) {
  const [selection, setSelection] = useState<ShareVersionSelection>({
    kind: 'current',
  })

  const [policy, setPolicy] = useState(() => sharePurposeDefaults('review'))
  const [label, setLabel] = useState('')
  const [password, setPassword] = useState('')
  const [passwordEnabled, setPasswordEnabled] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [retry, setRetry] = useState<{ operationId: string; message: string }>()
  const [expiresAt, setExpiresAt] = useState<Date>()

  function reset() {
    setLabel('')
    setPassword('')
    setPasswordEnabled(false)
    setError(null)
    setExpiresAt(undefined)
    setPolicy(sharePurposeDefaults('review'))
    setSelection({ kind: 'current' })
  }

  useLayoutEffect(() => {
    if (open) reset()
  }, [open])

  useLayoutEffect(() => {
    setSelection({ kind: 'current' })
    setError(null)
  }, [resumeId])

  // 只在这次表单未改动且上次结果未知时复用操作号。
  useLayoutEffect(() => {
    setRetry(undefined)
  }, [
    open,
    resumeId,
    selection,
    policy,
    label,
    password,
    passwordEnabled,
    expiresAt,
  ])

  const handleCreate = async () => {
    if (!open || !resumeId || submitting) return

    setError(null)

    if (passwordEnabled && !password.trim()) {
      setError('请输入访问密码')

      return
    }

    onSubmittingChange(true)

    const operationId = retry?.operationId ?? crypto.randomUUID()

    try {
      const created = await onCreate(selection, {
        operationId,
        label: label.trim() || null,
        password: passwordEnabled ? password.trim() : null,
        expiresAt: dateToExpiryIso(expiresAt),
        ...policy,
      })

      if (created && !resumeField) reset()
    } catch (error) {
      if (!(error instanceof IncompleteShareCreation)) throw error

      setRetry({ operationId, message: error.message })
    } finally {
      onSubmittingChange(false)
    }
  }

  return (
    <form
      id={formId}
      className='min-w-0 space-y-5'
      aria-busy={submitting}
      onSubmit={(event) => {
        event.preventDefault()
        handleCreate()
      }}
    >
      <FieldGroup className='grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2'>
        {resumeField}
        <Field
          className={
            resumeField ? 'min-w-0 gap-2' : 'min-w-0 gap-2 sm:col-span-2'
          }
        >
          <FieldLabel htmlFor={formId + '-version'}>分享版本</FieldLabel>
          <VersionSelector
            id={formId + '-version'}
            key={resumeId}
            value={selection}
            freezeCurrent={policy.purpose === 'application'}
            resumeId={resumeId}
            disabled={!open || !resumeId || submitting}
            onChange={(value) => {
              setError(null)

              setSelection(value)
            }}
          />
        </Field>
      </FieldGroup>
      {retry && (
        <p role='alert' className='text-sm text-destructive'>
          {retry.message}
        </p>
      )}
      <PurposePicker
        purpose={policy.purpose}
        onPurposeChange={(purpose) => {
          if (purpose !== policy.purpose) {
            setError(null)
          }

          setPolicy(sharePurposeDefaults(purpose))
        }}
        disabled={submitting}
      />
      <LinkFields
        label={label}
        expiresAt={expiresAt}
        onLabelChange={setLabel}
        onExpiryChange={setExpiresAt}
        disabled={submitting}
      />
      <PurposeFields
        {...policy}
        onShowPhoneChange={(showPhone) => setPolicy({ ...policy, showPhone })}
        onShowEmailChange={(showEmail) => setPolicy({ ...policy, showEmail })}
        onAllowCommentsChange={(allowComments) =>
          setPolicy({ ...policy, allowComments })
        }
        disabled={submitting}
      >
        <PasswordField
          enabled={passwordEnabled}
          value={password}
          disabled={submitting}
          error={error}
          onEnabledChange={(enabled) => {
            setPasswordEnabled(enabled)
            setError(null)
          }}
          onChange={(value) => {
            setPassword(value)
            setError(null)
          }}
        />
      </PurposeFields>
    </form>
  )
}
