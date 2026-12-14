import PurposeFields from '../purpose-fields'
import type { ResumeShareRecord } from '@/lib/supabase/resume/share.types'
import { useReducedMotion } from '@/hooks/use-reduced-motion'
import { useLayoutEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { Switch } from '@/components/ui/switch'
import { DURATION, EASE } from '@/lib/motion'
import useShareStore from '@/store/share'
import { useShareDialogFocus } from '../../hooks/use-share-dialog-focus'
import { dateToExpiryIso, expiryIsoToDate, findShareById } from '../../utils'
import DateField from '../quick-dialog/date-field'
import VisibilityIcon from '../visibility-icon'

export default function SettingsDialog({
  returnFocusTo,
}: {
  returnFocusTo?: HTMLElement | null
}) {
  const reduceMotion = useReducedMotion()

  const settingsDialogOpen = useShareStore((state) => state.settingsDialogOpen)
  const settingsShareId = useShareStore((state) => state.settingsShareId)

  const share = useShareStore((state) =>
    findShareById(state.pageShares, state.shares, settingsShareId),
  )

  const busy = useShareStore((state) =>
    Boolean(settingsShareId && state.pendingShareIds.includes(settingsShareId)),
  )

  const { closeSettingsDialog, updateSettings } = useShareStore.getState()

  const [retainedShare, setRetainedShare] = useState<ResumeShareRecord | null>(
    null,
  )

  const renderedShare =
    retainedShare?.id === settingsShareId ? retainedShare : share

  const initializedShareIdRef = useRef<string | null>(null)
  const dialogFocus = useShareDialogFocus(returnFocusTo)

  const [showPhone, setShowPhone] = useState(true)
  const [showEmail, setShowEmail] = useState(true)
  const [label, setLabel] = useState('')
  const [expiresAt, setExpiresAt] = useState<Date | undefined>()
  const [passwordEnabled, setPasswordEnabled] = useState(false)
  const [allowComments, setAllowComments] = useState(true)
  const [password, setPassword] = useState('')

  const [showCurrentPasswordState, setShowCurrentPasswordState] =
    useState(false)

  const [showNewPassword, setShowNewPassword] = useState(false)
  const [validationError, setValidationError] = useState<string | null>(null)

  useLayoutEffect(() => {
    if (!settingsDialogOpen) {
      initializedShareIdRef.current = null

      return
    }
    if (!share || initializedShareIdRef.current === share.id) return

    initializedShareIdRef.current = share.id
    setRetainedShare(share)
    setShowPhone(share.showPhone)
    setShowEmail(share.showEmail)
    setLabel(share?.label ?? '')
    setExpiresAt(expiryIsoToDate(share?.expires_at ?? null))
    setPasswordEnabled(Boolean(share?.has_password))
    setAllowComments(share?.allowComments ?? true)
    setPassword('')
    setShowCurrentPasswordState(false)
    setShowNewPassword(false)
    setValidationError(null)
  }, [settingsDialogOpen, share])

  const original = renderedShare
  const originalDate = expiryIsoToDate(original?.expires_at ?? null)

  const expiryChanged =
    expiresAt?.toDateString() !== originalDate?.toDateString()

  const nextPassword = password.trim()
  const nextLabel = label.trim() || null

  const nextComments =
    original?.purpose !== 'showcase' && showPhone && showEmail && allowComments

  const changed =
    original &&
    (nextLabel !== original.label ||
      expiryChanged ||
      passwordEnabled !== original.has_password ||
      (passwordEnabled && Boolean(nextPassword)) ||
      nextComments !== original.allowComments ||
      showPhone !== original.showPhone ||
      showEmail !== original.showEmail)

  const handleSave = async () => {
    if (!share || !changed) return

    if (passwordEnabled && !share.has_password && !nextPassword) {
      setValidationError('开启密码访问时，请输入一个访问密码。')

      return
    }

    setValidationError(null)

    try {
      await updateSettings(share.id, {
        label: nextLabel,
        expiresAt: expiryChanged
          ? dateToExpiryIso(expiresAt)
          : original.expires_at,
        password: passwordEnabled
          ? nextPassword || undefined
          : original.has_password
            ? null
            : undefined,
        allowComments: nextComments,
        showPhone,
        showEmail,
      })

      toast.success('分享设置已更新')
      closeSettingsDialog()
    } catch {
      toast.error('保存设置失败')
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
        inert={!settingsDialogOpen}
        className='flex max-h-[calc(100dvh-2rem)] min-w-0 flex-col gap-5 overflow-hidden sm:max-w-xl data-[state=closed]:pointer-events-none'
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
        <DialogHeader className='shrink-0 pr-6'>
          <DialogTitle>编辑分享设置</DialogTitle>
          <DialogDescription className='sr-only'>
            修改分享链接和访问权限。
          </DialogDescription>
        </DialogHeader>

        <FieldGroup className='scrollbar-thin-subtle min-h-0 min-w-0 flex-1 gap-5 overflow-y-auto overscroll-contain pr-1'>
          {renderedShare?.purpose ? (
            <PurposeFields
              purpose={renderedShare.purpose}
              showPhone={showPhone}
              showEmail={showEmail}
              onShowPhoneChange={setShowPhone}
              onShowEmailChange={setShowEmail}
              disabled={busy}
            />
          ) : (
            <p className='text-sm text-muted-foreground'>
              原有分享 · 保持原来的用途与联系方式设置
            </p>
          )}
          <p className='text-xs text-muted-foreground'>
            {renderedShare?.source.kind === 'history'
              ? `固定版本 · V${renderedShare.source.versionNo}，后续编辑不会改变此链接的内容。`
              : '随编辑更新，访问者会看到你保存到云端的最新内容。'}
          </p>
          <Field>
            <FieldLabel htmlFor='edit-share-label'>链接名称</FieldLabel>
            <Input
              id='edit-share-label'
              value={label}
              onChange={(event) => setLabel(event.target.value)}
              placeholder='如：字节专用'
              maxLength={120}
              disabled={busy}
            />
          </Field>

          <Field className='min-w-0'>
            <FieldLabel>有效期</FieldLabel>
            <DateField
              value={expiresAt}
              onChange={setExpiresAt}
              disabled={busy}
            />
          </Field>

          <Field orientation='horizontal' className='border-t pt-4'>
            <FieldContent>
              <FieldLabel htmlFor='edit-share-comments-enabled'>
                允许评论
              </FieldLabel>
              <FieldDescription>
                关闭并保存后，所有访问者转为只读，已有评论和草稿保留。
              </FieldDescription>
            </FieldContent>
            <Switch
              id='edit-share-comments-enabled'
              checked={
                renderedShare?.purpose !== 'showcase' &&
                showPhone &&
                showEmail &&
                allowComments
              }
              disabled={
                busy ||
                renderedShare?.purpose === 'showcase' ||
                !showPhone ||
                !showEmail
              }
              onCheckedChange={setAllowComments}
            />
          </Field>

          <Collapsible open={passwordEnabled}>
            <Field orientation='horizontal' className='border-t pt-4'>
              <FieldContent>
                <FieldLabel htmlFor='edit-share-password-enabled'>
                  需要访问密码
                </FieldLabel>
                <FieldDescription>
                  保存设置后生效，已发出的链接也会同步更新。
                </FieldDescription>
              </FieldContent>
              <Switch
                id='edit-share-password-enabled'
                checked={passwordEnabled}
                disabled={busy}
                aria-controls='edit-share-password-fields'
                onCheckedChange={setPasswordEnabled}
              />
            </Field>

            <CollapsibleContent
              id='edit-share-password-fields'
              inert={!passwordEnabled || !settingsDialogOpen}
              aria-hidden={!passwordEnabled}
              style={{
                animationDuration: `${(reduceMotion ? 0 : passwordEnabled ? DURATION.base : DURATION.fast) * 1000}ms`,
                animationTimingFunction: `cubic-bezier(${(passwordEnabled ? EASE.out : EASE.in).join(',')})`,
              }}
            >
              <div className='space-y-4 pt-4'>
                {renderedShare?.has_password && (
                  <Field>
                    <FieldLabel>当前密码</FieldLabel>
                    <div className='flex min-w-0 gap-2'>
                      <Input
                        readOnly
                        disabled={busy}
                        value={
                          showCurrentPasswordState
                            ? '已设置（出于安全原因不可恢复明文）'
                            : '••••••••'
                        }
                        className='min-w-0'
                      />
                      <Button
                        type='button'
                        variant='outline'
                        size='icon'
                        disabled={busy}
                        aria-label={
                          showCurrentPasswordState
                            ? '隐藏当前密码状态'
                            : '显示当前密码状态'
                        }
                        onClick={() =>
                          setShowCurrentPasswordState((value) => !value)
                        }
                      >
                        <VisibilityIcon visible={showCurrentPasswordState} />
                      </Button>
                    </div>
                  </Field>
                )}
                <Field data-invalid={Boolean(validationError)}>
                  <FieldLabel htmlFor='edit-share-password'>
                    {renderedShare?.has_password
                      ? '新密码（可选）'
                      : '访问密码'}
                  </FieldLabel>
                  <div className='flex min-w-0 gap-2'>
                    <Input
                      id='edit-share-password'
                      type={showNewPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(event) => {
                        setPassword(event.target.value)
                        setValidationError(null)
                      }}
                      placeholder={
                        renderedShare?.has_password
                          ? '留空则保持当前密码'
                          : '请输入访问密码'
                      }
                      className='min-w-0'
                      maxLength={128}
                      autoComplete='new-password'
                      disabled={busy}
                      aria-invalid={Boolean(validationError)}
                    />
                    <Button
                      type='button'
                      variant='outline'
                      size='icon'
                      disabled={busy}
                      aria-label={showNewPassword ? '隐藏新密码' : '显示新密码'}
                      onClick={() => setShowNewPassword((value) => !value)}
                    >
                      <VisibilityIcon visible={showNewPassword} />
                    </Button>
                  </div>
                  {validationError && (
                    <FieldError>{validationError}</FieldError>
                  )}
                </Field>
              </div>
            </CollapsibleContent>
          </Collapsible>
        </FieldGroup>

        <DialogFooter className='shrink-0 border-t pt-4'>
          <Button
            variant='outline'
            onClick={closeSettingsDialog}
            disabled={busy}
          >
            取消
          </Button>
          <Button onClick={handleSave} disabled={!share || !changed || busy}>
            {busy && <Spinner data-icon='inline-start' />}
            {busy ? '正在保存…' : '保存设置'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
