import PurposeFields from '../purpose-fields'
import { passwordEdit } from '@/modules/share/domain/link'
import {
  SharePasswordRequired,
  ShareSettingsConflict,
  ShareChangeUnconfirmed,
} from '@/modules/share/contracts/publication'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { useLayoutEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { FileText } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { SHARE_PURPOSE_LABELS } from '@/modules/share/domain/purpose'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Spinner } from '@/components/ui/spinner'
import { DURATION, EASE } from '@/lib/motion'
import useShareStore from '@/modules/share/flows/store'
import { useShareDialogFocus } from '../../hooks/use-share-dialog-focus'
import {
  dateToExpiryIso,
  expiryIsoToDate,
  formatShareVersionSource,
} from '@/modules/share/flows/presentation'
import { useShareDialogSnapshot } from '../../hooks/use-share-dialog-snapshot'
import LinkFields from '../link-fields'
import PasswordField from '../password-field'

export default function SettingsDialog({
  returnFocusTo,
}: {
  returnFocusTo?: HTMLElement | null
}) {
  const reduceMotion = useReducedMotion()
  const titleRef = useRef<HTMLHeadingElement>(null)

  const settingsDialogOpen = useShareStore((state) => state.settingsDialogOpen)
  const settingsShareId = useShareStore((state) => state.settingsShareId)

  const renderedShare = useShareDialogSnapshot(
    settingsDialogOpen,
    settingsShareId,
  )

  const busy = useShareStore((state) =>
    Boolean(settingsShareId && state.pendingShareIds.includes(settingsShareId)),
  )

  const { closeSettingsDialog, updateSettings } = useShareStore.getState()

  const dialogFocus = useShareDialogFocus(returnFocusTo)

  const [showPhone, setShowPhone] = useState(true)
  const [showEmail, setShowEmail] = useState(true)
  const [label, setLabel] = useState('')
  const [expiresAt, setExpiresAt] = useState<Date | undefined>()
  const [passwordEnabled, setPasswordEnabled] = useState(false)
  const [allowComments, setAllowComments] = useState(true)
  const [password, setPassword] = useState('')

  const [validationError, setValidationError] = useState<string | null>(null)

  useLayoutEffect(() => {
    const share = renderedShare

    if (!settingsDialogOpen || !share) return

    setShowPhone(share.showPhone)
    setShowEmail(share.showEmail)
    setLabel(share?.label ?? '')
    setExpiresAt(expiryIsoToDate(share?.expires_at ?? null))
    setPasswordEnabled(Boolean(share?.has_password))
    setAllowComments(share?.allowComments ?? true)
    setPassword('')
    setValidationError(null)
  }, [settingsDialogOpen, renderedShare])

  const original = renderedShare
  const originalDate = expiryIsoToDate(original?.expires_at ?? null)

  const expiryChanged =
    expiresAt?.toDateString() !== originalDate?.toDateString()

  const nextPassword = passwordEdit(
    Boolean(original?.has_password),
    passwordEnabled,
    password,
  )

  const nextLabel = label.trim() || null

  const changed =
    original &&
    (nextLabel !== original.label ||
      expiryChanged ||
      passwordEnabled !== original.has_password ||
      (passwordEnabled && Boolean(nextPassword)) ||
      allowComments !== original.allowComments ||
      showPhone !== original.showPhone ||
      showEmail !== original.showEmail)

  const handleSave = async () => {
    if (!original || !changed) return

    if (passwordEnabled && !original.has_password && !nextPassword) {
      setValidationError('请输入访问密码')

      return
    }

    setValidationError(null)

    try {
      await updateSettings(original, {
        label: nextLabel,
        expiresAt: expiryChanged
          ? dateToExpiryIso(expiresAt)
          : original.expires_at,
        password: nextPassword,
        allowComments,
        showPhone,
        showEmail,
      })

      toast.success('分享设置已更新')
      closeSettingsDialog()
    } catch (error) {
      if (error instanceof ShareSettingsConflict) {
        closeSettingsDialog()
        toast.error(error.message)

        return
      }

      toast.error(
        error instanceof SharePasswordRequired ||
          error instanceof ShareChangeUnconfirmed
          ? error.message
          : '保存设置失败',
      )
    }
  }

  return (
    <Dialog
      open={settingsDialogOpen}
      onOpenChange={(open) => {
        if (!open && !busy) closeSettingsDialog()
      }}
    >
      <DialogContent
        {...dialogFocus}
        onOpenAutoFocus={(event) => {
          dialogFocus.onOpenAutoFocus()
          event.preventDefault()
          titleRef.current?.focus({ preventScroll: true })
        }}
        inert={!settingsDialogOpen}
        className='flex max-h-[calc(100dvh-2rem)] min-w-0 flex-col gap-0 overflow-hidden p-0 sm:max-w-lg data-[state=closed]:pointer-events-none'
        overlayClassName={
          reduceMotion
            ? 'data-[state=open]:duration-0 data-[state=closed]:duration-0'
            : undefined
        }
        style={{
          animationDuration: `${(reduceMotion ? 0 : settingsDialogOpen ? DURATION.base : DURATION.fast) * 1000}ms`,
          animationTimingFunction: `cubic-bezier(${(settingsDialogOpen ? EASE.out : EASE.in).join(',')})`,
        }}
      >
        <DialogHeader className='min-w-0 shrink-0 gap-2 px-4 pt-5 pr-14 sm:pl-6'>
          <DialogTitle
            ref={titleRef}
            tabIndex={-1}
            className='flex flex-wrap items-center gap-2 text-base font-semibold outline-none'
          >
            编辑分享设置
            {renderedShare?.purpose && (
              <Badge variant='secondary' className='rounded-md font-normal'>
                {SHARE_PURPOSE_LABELS[renderedShare.purpose]}
              </Badge>
            )}
          </DialogTitle>
          <DialogDescription className='flex min-w-0 items-center gap-1.5 text-[13px]'>
            <FileText aria-hidden className='size-3.5 shrink-0' />
            <span className='min-w-0 truncate'>
              {renderedShare?.display_name || '未命名简历'}
            </span>
            {renderedShare && (
              <>
                <span aria-hidden>·</span>
                <span className='min-w-0 truncate'>
                  {formatShareVersionSource(renderedShare.source)}
                </span>
              </>
            )}
          </DialogDescription>
        </DialogHeader>

        <div className='scrollbar-thin-subtle min-h-0 min-w-0 space-y-5 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6'>
          <LinkFields
            label={label}
            expiresAt={expiresAt}
            onLabelChange={setLabel}
            onExpiryChange={setExpiresAt}
            disabled={busy}
          />
          <PurposeFields
            showPhone={showPhone}
            showEmail={showEmail}
            allowComments={allowComments}
            onShowPhoneChange={setShowPhone}
            onShowEmailChange={setShowEmail}
            onAllowCommentsChange={setAllowComments}
            disabled={busy}
          >
            <PasswordField
              enabled={passwordEnabled}
              hasPassword={renderedShare?.has_password}
              value={password}
              disabled={busy}
              error={validationError}
              onEnabledChange={(enabled) => {
                setPasswordEnabled(enabled)
                setValidationError(null)
              }}
              onChange={(value) => {
                setPassword(value)
                setValidationError(null)
              }}
            />
          </PurposeFields>
        </div>

        <DialogFooter className='shrink-0 flex-row justify-end border-t px-4 py-3 sm:px-6'>
          <Button
            variant='outline'
            onClick={closeSettingsDialog}
            disabled={busy}
          >
            取消
          </Button>
          <Button
            onClick={handleSave}
            disabled={!renderedShare || !changed || busy}
          >
            {busy && <Spinner data-icon='inline-start' />}
            {busy ? '正在保存…' : '保存设置'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
