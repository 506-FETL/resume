import { useLayoutEffect, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { IncompleteShareCreation } from '@/modules/share/contracts/publication'
import { sharePurposeDefaults } from '@/modules/share/domain/purpose'
import type {
  CreateShareOptions,
  ShareVersionSelection,
} from '@/modules/share/contracts/share.types'
import { dateToExpiryIso } from '@/flows/share/presentation'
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
  const [restart, setRestart] = useState(false)
  const [incomplete, setIncomplete] = useState<IncompleteShareCreation>()
  const [expiresAt, setExpiresAt] = useState<Date>()

  function reset() {
    setLabel('')
    setPassword('')
    setPasswordEnabled(false)
    setError(null)
    setIncomplete(undefined)
    setRestart(false)
    setExpiresAt(undefined)
    setPolicy(sharePurposeDefaults('review'))
    setSelection({ kind: 'current' })
  }

  useLayoutEffect(() => {
    if (open) reset()
  }, [open])

  useLayoutEffect(() => {
    setSelection({ kind: 'current' })
    setIncomplete(undefined)
    setRestart(false)
  }, [resumeId])

  const handleCreate = async () => {
    if (!open || !resumeId || submitting) return

    if (passwordEnabled && !password.trim()) {
      setError('请输入访问密码')

      return
    }

    onSubmittingChange(true)

    try {
      const created = await onCreate(selection, {
        label: label.trim() || null,
        password: passwordEnabled ? password.trim() : null,
        expiresAt: dateToExpiryIso(expiresAt),
        ...policy,
        ...(restart ? { restartFromCurrent: true } : {}),
      })

      if (created && !resumeField) reset()
    } catch (error) {
      if (!(error instanceof IncompleteShareCreation)) throw error

      setRestart(false)
      setIncomplete(error)

      if (error.frozen)
        setSelection({ kind: 'history', versionId: error.frozen.versionId })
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
            source={incomplete?.frozen}
            freezeCurrent={policy.purpose === 'application'}
            resumeId={resumeId}
            disabled={!open || !resumeId || submitting}
            onChange={(value) => {
              setRestart(
                value.kind === 'current' && Boolean(incomplete?.frozen),
              )

              setSelection(value)
              setIncomplete(undefined)
            }}
          />
        </Field>
      </FieldGroup>
      {incomplete && (
        <div role='alert' className='text-sm text-destructive'>
          {incomplete.message}
          {incomplete.frozen && (
            <Button
              type='button'
              variant='link'
              disabled={submitting}
              onClick={() => {
                setRestart(true)
                setSelection({ kind: 'current' })
                setIncomplete(undefined)
              }}
            >
              改用最新云端内容
            </Button>
          )}
        </div>
      )}
      <PurposePicker
        purpose={policy.purpose}
        onPurposeChange={(purpose) => setPolicy(sharePurposeDefaults(purpose))}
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
