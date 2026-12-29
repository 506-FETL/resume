import useResumeConfigStore from '@/modules/resume/store/config'
import { Space, SlidersHorizontal } from 'lucide-react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { FontFields } from '../font-settings'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import type { SpacingSettingsProps } from './fields'
import { useSpacingSettings } from './use-spacing-settings'

export function SpacingSettings({
  isMobile,
  disabled,
  precision = false,
}: SpacingSettingsProps & { precision?: boolean }) {
  const {
    open,
    fineMode,
    draft,
    pendingExit,
    setPendingExit,
    fieldStates,
    allFieldsValid,
    requestExit,
    handleOpenChange,
    handleFineModeChange,
    handleDraftChange,
    handleConfirm,
    handleMenuKeyDown,
    handleProtectedDismiss,
    handleDiscardChanges,
  } = useSpacingSettings()

  const spacingFields = (
    <>
      <DropdownMenuLabel
        id='spacing-settings-title'
        className='flex items-center justify-between gap-4 text-base md:text-sm'
      >
        <span>{isMobile ? '间距' : '间距设置'}</span>
        <div className='flex items-center gap-2'>
          <Label
            htmlFor='fine-spacing-control'
            className='text-xs font-normal text-muted-foreground'
          >
            精细控制
          </Label>
          <Switch
            id='fine-spacing-control'
            checked={fineMode}
            disabled={disabled}
            onCheckedChange={handleFineModeChange}
          />
        </div>
      </DropdownMenuLabel>
      <DropdownMenuSeparator />

      {fineMode ? (
        <div className='flex flex-col gap-4 p-3 md:p-4'>
          {fieldStates.map(({ field, validation }) => {
            const inputId = `fine-spacing-${field.key}`
            const errorId = `${inputId}-error`

            return (
              <div key={field.key} className='flex flex-col gap-2'>
                <Label htmlFor={inputId} className='text-sm font-medium'>
                  {field.label}
                </Label>
                <div className='relative'>
                  <Input
                    id={inputId}
                    type='text'
                    inputMode='decimal'
                    value={draft[field.key]}
                    disabled={disabled}
                    aria-invalid={validation.error !== null}
                    aria-describedby={validation.error ? errorId : undefined}
                    className='pr-12'
                    onChange={(event) =>
                      handleDraftChange(field, event.target.value)
                    }
                  />
                  <span className='pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground'>
                    {field.suffix}
                  </span>
                </div>
                {validation.error && (
                  <p id={errorId} className='text-xs text-destructive'>
                    {validation.error}
                  </p>
                )}
              </div>
            )
          })}

          <div className='flex justify-end gap-2 pt-1'>
            <Button
              type='button'
              variant='outline'
              size='sm'
              onClick={() => requestExit('close')}
            >
              取消
            </Button>
            <Button
              type='button'
              size='sm'
              disabled={disabled || !allFieldsValid}
              onClick={handleConfirm}
            >
              确认
            </Button>
          </div>
        </div>
      ) : (
        <SpacingSliders disabled={disabled} />
      )}
    </>
  )

  return (
    <>
      <DropdownMenu
        open={open}
        onOpenChange={(next) => {
          handleOpenChange(next)

          if (next && precision && !fineMode) handleFineModeChange(true)
        }}
      >
        <DropdownMenuTrigger asChild>
          <Button
            aria-label={
              precision ? '精细调整' : isMobile ? '排版设置' : '间距设置'
            }
            variant={precision ? 'ghost' : 'outline'}
            size={precision ? 'sm' : isMobile ? 'icon' : 'sm'}
            className={cn(
              isMobile && 'size-9',
              precision &&
                '-mr-2 text-muted-foreground hover:text-foreground max-md:h-9',
            )}
            disabled={disabled}
          >
            {isMobile || precision ? (
              <SlidersHorizontal />
            ) : (
              <Space data-icon='inline-start' />
            )}
            {!isMobile && <span>{precision ? '精细调整' : '间距'}</span>}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          role='dialog'
          aria-label={
            precision ? '精细调整' : isMobile ? '排版设置' : '间距设置'
          }
          className='w-80 max-w-[calc(100vw-2rem)]'
          side={isMobile || precision ? 'bottom' : 'right'}
          align={precision ? 'end' : 'start'}
          collisionPadding={12}
          onKeyDown={handleMenuKeyDown}
          onInteractOutside={handleProtectedDismiss}
          onEscapeKeyDown={handleProtectedDismiss}
        >
          {isMobile ? (
            <Tabs defaultValue='spacing' className='gap-1'>
              <TabsList aria-label='排版设置' className='w-full'>
                <TabsTrigger value='spacing'>间距设置</TabsTrigger>
                <TabsTrigger value='font'>字体设置</TabsTrigger>
              </TabsList>
              <TabsContent value='spacing'>{spacingFields}</TabsContent>
              <TabsContent value='font'>
                <FontFields disabled={disabled} />
              </TabsContent>
            </Tabs>
          ) : (
            spacingFields
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <AlertDialog
        open={pendingExit !== null}
        onOpenChange={(nextOpen) => !nextOpen && setPendingExit(null)}
      >
        <AlertDialogContent size='sm'>
          <AlertDialogHeader>
            <AlertDialogTitle>放弃未保存的间距修改？</AlertDialogTitle>
            <AlertDialogDescription>
              当前精细间距尚未确认，放弃后页面将恢复为上次保存的设置。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>继续编辑</AlertDialogCancel>
            <AlertDialogAction
              variant='destructive'
              onClick={handleDiscardChanges}
            >
              放弃修改
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

export function SpacingSliders({ disabled }: { disabled: boolean }) {
  const spacing = useResumeConfigStore((state) => state.spacing)
  const updateSpacing = useResumeConfigStore((state) => state.updateSpacing)

  return (
    <div className='flex flex-col gap-4 p-3 md:gap-6 md:p-4'>
      {/* 模块上下间距 */}
      <div className='flex flex-col gap-2'>
        <div className='flex items-center justify-between'>
          <Label className='text-sm font-medium'>模块上下间距</Label>
          <span className='text-sm font-semibold text-muted-foreground'>
            {spacing.sectionSpacing}
            px
          </span>
        </div>
        <Slider
          aria-label='模块上下间距'
          value={[spacing.sectionSpacing]}
          onValueChange={([value]) => updateSpacing({ sectionSpacing: value })}
          disabled={disabled}
          min={0}
          max={100}
          step={1}
          className='w-full'
        />
      </div>

      {/* 行间距 */}
      <div className='flex flex-col gap-2'>
        <div className='flex items-center justify-between'>
          <Label className='text-sm font-medium'>行间距</Label>
          <span className='text-sm font-semibold text-muted-foreground'>
            {spacing.lineHeight.toFixed(1)}
          </span>
        </div>
        <Slider
          aria-label='行间距'
          value={[spacing.lineHeight * 10]}
          onValueChange={([value]) => updateSpacing({ lineHeight: value / 10 })}
          disabled={disabled}
          min={10}
          max={30}
          step={1}
          className='w-full'
        />
      </div>

      {/* 页面边距 */}
      <div className='flex flex-col gap-2'>
        <div className='flex items-center justify-between'>
          <Label className='text-sm font-medium'>页面边距</Label>
          <span className='text-sm font-semibold text-muted-foreground'>
            {spacing.pageMargin}
            px
          </span>
        </div>
        <Slider
          aria-label='页面边距'
          value={[spacing.pageMargin]}
          onValueChange={([value]) => updateSpacing({ pageMargin: value })}
          disabled={disabled}
          min={0}
          max={100}
          step={1}
          className='w-full'
        />
      </div>
    </div>
  )
}
