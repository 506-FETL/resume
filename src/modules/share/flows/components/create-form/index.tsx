import { useLayoutEffect, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { IncompleteShareCreation } from '@/modules/share/contracts/publication'
import { sharePurposeDefaults } from '@/modules/share/domain/purpose'
import type {
  CreateShareOptions,
  ShareVersionSelection,
} from '@/modules/share/contracts/share.types'
import { confirmShareResult } from '../../publication/guard'
import {
  describeRecoveredLink,
  dateToExpiryIso,
} from '@/modules/share/flows/presentation'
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
  const [restart, setRestart] = useState<CreateShareOptions['recovery']>()
  const [incomplete, setIncomplete] = useState<IncompleteShareCreation>()
  const [expiresAt, setExpiresAt] = useState<Date>()

  const replace =
    policy.purpose === 'application' ? incomplete?.replaceAction : undefined

  const resume = incomplete?.resumeAction
  const checkpoint = incomplete?.checkpoint

  async function acknowledgeResult() {
    if (!open || !checkpoint || submitting) return

    onSubmittingChange(true)

    try {
      await confirmShareResult(checkpoint)
      setIncomplete(undefined)
      setError(null)
    } catch {
      setIncomplete(undefined)
      setError(null)
      toast.error('确认未完成，请重新核实上次分享')
    } finally {
      onSubmittingChange(false)
    }
  }

  function reset() {
    setLabel('')
    setPassword('')
    setPasswordEnabled(false)
    setError(null)
    setIncomplete(undefined)
    setRestart(undefined)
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
    setIncomplete(undefined)
    setRestart(undefined)
  }, [resumeId])

  const handleCreate = async (
    recovery: CreateShareOptions['recovery'] = restart,
  ) => {
    if (!open || !resumeId || submitting) return

    if (checkpoint || (resume && !recovery)) {
      setError(
        checkpoint
          ? '请先核对上次分享的结果'
          : replace
            ? '请先选择原稿或最新内容'
            : '请先确认是否继续使用原稿',
      )

      return
    }

    setError(null)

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
        recovery,
      })

      if (created && !resumeField) reset()
    } catch (error) {
      if (!(error instanceof IncompleteShareCreation)) throw error

      setRestart(undefined)
      setIncomplete(error)

      if (error.frozen && error.phase !== 'recovered')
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
              setError(null)
              setRestart(value.kind === 'current' ? replace : undefined)

              setSelection(value)
              setIncomplete(undefined)
            }}
          />
        </Field>
      </FieldGroup>
      {incomplete && (
        <div role='alert' className='text-sm text-destructive'>
          <p className='text-pretty'>{incomplete.message}</p>
          {checkpoint?.phase === 'published' && (
            <p>{describeRecoveredLink(checkpoint, Date.now())}</p>
          )}
          {checkpoint && (
            <Button
              type='button'
              variant='link'
              className='px-0'
              disabled={submitting}
              onClick={acknowledgeResult}
            >
              我已核对
            </Button>
          )}
          {(resume || replace) && (
            <div className='flex flex-wrap gap-x-5 mt-1'>
              {resume && (
                <Button
                  type='button'
                  variant='link'
                  className='px-0'
                  disabled={submitting}
                  onClick={() => handleCreate(resume)}
                >
                  继续用原稿创建
                </Button>
              )}
              {replace && (
                <Button
                  type='button'
                  variant='link'
                  className='px-0'
                  disabled={submitting}
                  onClick={() => {
                    setError(null)
                    setRestart(replace)
                    setSelection({ kind: 'current' })
                    setIncomplete(undefined)
                  }}
                >
                  改用最新云端内容
                </Button>
              )}
            </div>
          )}
        </div>
      )}
      {error && (checkpoint || resume || !passwordEnabled) && (
        <p role='alert' className='text-sm text-destructive'>
          {error}
        </p>
      )}
      <PurposePicker
        purpose={policy.purpose}
        onPurposeChange={(purpose) => {
          if (purpose !== policy.purpose) {
            setError(null)
            setRestart(undefined)
            setIncomplete(undefined)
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
          error={checkpoint || resume ? null : error}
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
