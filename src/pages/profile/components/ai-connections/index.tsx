import { useRef, useState, type ReactNode, type FormEvent } from 'react'
import { CircleCheck, Plus, Pencil, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogTrigger,
  DialogClose,
} from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { changeConnection } from '@/modules/model/adapters/connections'
import { useConnections } from '@/modules/model/flows/use-connections'
import type {
  AiConnection,
  ConnectionChange,
} from '@/modules/model/contracts/connections'
import { Spinner } from '@/components/ui/spinner'
import { ProviderIcon } from '@/modules/model/flows/components/provider-icon'
import { ConnectionFields } from './connection-form'

type Action =
  | { action: 'save'; connection?: AiConnection }
  | { action: 'activate' | 'delete' | 'platform'; connection: AiConnection }

function ConnectionDialog({
  userId,
  children,
  ...props
}: Action & { userId: string; children: ReactNode }) {
  const formRef = useRef<HTMLFormElement>(null)
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const reduced = useReducedMotion()
  const { action, connection } = props

  const title = {
    save: connection ? '编辑连接' : '添加连接',
    delete: '删除「' + connection?.name + '」？',
    activate: '启用「' + connection?.name + '」？',
    platform: '切回平台服务？',
  }[action]

  const description = {
    save: connection?.active
      ? '保存即生效，测试可能计费。'
      : '测试可能产生费用。',
    delete: '保存的 API Key 将一并删除，无法恢复。',
    activate:
      'AI 请求中的简历、岗位和对话内容将发往 ' +
      connection?.base_url +
      '，费用由服务商收取。',
    platform: '后续 AI 请求将使用平台额度。',
  }[action]

  const confirm = {
    save: '测试并保存',
    delete: '删除连接',
    activate: '启用连接',
    platform: '切回平台',
  }[action]

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const form = new FormData(event.currentTarget)
    const field = (key: string) => String(form.get(key) ?? '').trim()

    const input: ConnectionChange =
      props.action === 'save'
        ? {
            action: 'save',
            id: connection?.id ?? crypto.randomUUID(),
            revision: connection?.revision ?? null,
            name: field('name'),
            base_url: field('base_url'),
            model: field('model'),
            fast_model: field('fast_model'),
            apiKey: field('apiKey'),
          }
        : {
            action: props.action,
            id: props.connection.id,
            revision: props.connection.revision,
          }

    setPending(true)
    setError('')

    try {
      await changeConnection(userId, input)
      setOpen(false)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '请稍后重试。')
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (pending) return

        setError('')
        setOpen(next)
      }}
    >
      <DialogTrigger
        asChild
        onClick={(event) => event.currentTarget.focus({ preventScroll: true })}
      >
        {children}
      </DialogTrigger>
      <DialogContent
        className='max-h-[calc(100dvh-2rem)] gap-5 p-5 sm:p-6'
        showCloseButton={!pending}
        onPointerDownOutside={(event) => {
          const form = formRef.current

          if (!form?.querySelector('[role="combobox"][aria-expanded="true"]'))
            return

          event.preventDefault()

          // 快速点遮罩时，选项层的外部点击监听可能还没注册。移焦到弹窗使列表失焦收起。
          form
            .closest<HTMLElement>('[role="dialog"]')
            ?.focus({ preventScroll: true })
        }}
        style={reduced ? { animationDuration: '0s' } : undefined}
      >
        <DialogHeader>
          <DialogTitle className='flex items-center gap-2.5 pr-6 text-base font-semibold wrap-anywhere'>
            {action !== 'save' && (
              <ProviderIcon
                className='size-6'
                baseUrl={
                  action === 'platform' ? undefined : connection?.base_url
                }
              />
            )}
            {title}
          </DialogTitle>
          <DialogDescription className='wrap-anywhere'>
            {description}
          </DialogDescription>
        </DialogHeader>
        <form
          ref={formRef}
          className='-m-1 grid min-h-0 min-w-0 gap-5 overflow-y-auto p-1'
          onSubmit={submit}
          autoComplete='off'
        >
          {action === 'save' && (
            <fieldset disabled={pending} className='grid min-w-0 gap-4'>
              <ConnectionFields connection={connection} />
            </fieldset>
          )}
          {error && (
            <p role='alert' className='text-sm wrap-anywhere text-destructive'>
              {error}
            </p>
          )}
          <DialogFooter className='flex-row flex-wrap justify-end'>
            <DialogClose asChild>
              <Button type='button' variant='ghost' disabled={pending}>
                取消
              </Button>
            </DialogClose>
            <Button
              variant={action === 'delete' ? 'destructive' : 'default'}
              disabled={pending}
              aria-busy={pending}
              type='submit'
            >
              {pending && <Spinner aria-hidden />}
              {pending
                ? action === 'save'
                  ? '正在测试…'
                  : '处理中…'
                : confirm}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function CurrentLabel() {
  return (
    <span className='inline-flex shrink-0 items-center gap-1.5 text-[13px] font-medium text-emerald-700 dark:text-emerald-400'>
      <CircleCheck aria-hidden className='size-4' />
      使用中
    </span>
  )
}

export function AiConnections({ userId }: { userId: string }) {
  const { data, error, refetch, isFetching } = useConnections(userId)
  const active = data?.find((item) => item.active)

  return (
    <section
      className='min-w-0 @min-[780px]/profile:row-span-2'
      aria-label='AI 服务'
    >
      <div className='flex items-center justify-between gap-2 @min-[780px]/profile:-mt-1'>
        <h2 className='text-base leading-6 font-semibold sm:text-[17px]'>
          AI 服务
        </h2>
        <ConnectionDialog userId={userId} action='save'>
          <Button size='sm' variant='outline' disabled={!data}>
            <Plus />
            添加连接
          </Button>
        </ConnectionDialog>
      </div>
      {error && (
        <div className='mt-2 flex items-center gap-2'>
          <p role='status'>连接加载失败</p>
          <Button
            size='sm'
            variant='outline'
            disabled={isFetching}
            onClick={() => refetch()}
          >
            重试
          </Button>
        </div>
      )}
      {!data && !error && <Skeleton className='mt-2 h-16 w-full' />}
      {data && (
        <ul className='mt-2 divide-y'>
          <li className='flex min-h-16 items-center justify-between gap-2 py-3'>
            <div className='flex items-center gap-3 font-medium'>
              <ProviderIcon className='size-8' />
              GResume 平台
            </div>
            {active ? (
              <ConnectionDialog
                userId={userId}
                action='platform'
                connection={active}
              >
                <Button variant='outline' size='sm'>
                  切回平台
                </Button>
              </ConnectionDialog>
            ) : (
              <CurrentLabel />
            )}
          </li>
          {data.map((row) => (
            <li key={row.id} className='flex min-h-16 items-center gap-3 py-3'>
              <ProviderIcon className='size-8' baseUrl={row.base_url} />
              <div className='min-w-0 flex-1'>
                <div className='truncate font-medium' title={row.name}>
                  {row.name}
                </div>
                <div
                  className='truncate text-[13px] leading-5 text-muted-foreground'
                  title={row.model}
                >
                  {row.model}
                </div>
              </div>
              <div className='flex shrink-0 items-center gap-1 sm:gap-2'>
                {row.active ? (
                  <CurrentLabel />
                ) : (
                  <ConnectionDialog
                    userId={userId}
                    action='activate'
                    connection={row}
                  >
                    <Button variant='outline' size='sm'>
                      启用
                    </Button>
                  </ConnectionDialog>
                )}
                <ConnectionDialog
                  userId={userId}
                  action='save'
                  connection={row}
                >
                  <Button
                    variant='ghost'
                    size='icon'
                    className='text-muted-foreground'
                    aria-label={'编辑 ' + row.name}
                  >
                    <Pencil />
                  </Button>
                </ConnectionDialog>
                {!row.active && (
                  <ConnectionDialog
                    userId={userId}
                    action='delete'
                    connection={row}
                  >
                    <Button
                      variant='ghost'
                      size='icon'
                      className='text-muted-foreground hover:text-destructive'
                      aria-label={'删除 ' + row.name}
                    >
                      <Trash2 />
                    </Button>
                  </ConnectionDialog>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
