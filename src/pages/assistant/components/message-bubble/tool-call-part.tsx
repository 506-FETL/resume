import type { AiMessagePart } from '@/modules/assistant/contracts/types'
import {
  CircleAlert,
  CircleMinus,
  PanelRight,
  RotateCw,
  ShieldQuestion,
} from 'lucide-react'
import { motion } from 'motion/react'
import { memo, useState } from 'react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { Button } from '@/components/ui/button'
import { CodeBlock, CodeBlockContent } from '@/components/ui/code-block'
import AnimatedContent from '@/components/motion/animated-content'
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from '@/components/ui/trace'
import { getSkillToolLabel } from '@/modules/assistant/ui/skills/presentation'
import { isSkillTool } from '@/modules/assistant/application/skills/runtime'
import { DURATION, EASE } from '@/lib/motion'
import { getToolCategoryIcon } from '@/modules/assistant/flows/components/ai/tool-icons'
import useAssistantStore from '@/modules/assistant/store'
import { retryToolCall } from '../../tool-retry'
import { TOOL_CANVAS_META } from '../../utils'
import { fieldDiffStat } from '../diff/compute-field-diff'
import { DiffStat } from '@/components/diff/diff-view'

type ToolCallPart = Extract<AiMessagePart, { type: 'tool-call' }>

interface ToolCallPartProps {
  calls: ToolCallPart[]
  streaming?: boolean
}

export const ToolCallPartGroup = memo(function ToolCallPartGroup({
  calls,
  streaming = false,
}: ToolCallPartProps) {
  return (
    <Trace>
      {calls.map((call) => (
        <ToolCallRow key={call.toolCallId} call={call} streaming={streaming} />
      ))}
    </Trace>
  )
})

const ToolCallRow = memo(function ToolCallRow({
  call,
  streaming,
}: {
  call: ToolCallPart
  streaming: boolean
}) {
  const reducedMotion = useReducedMotion()
  const [open, setOpen] = useState(false)
  const meta = TOOL_CANVAS_META[call.toolName]

  const label =
    call.toolName === 'read_experience_source' &&
    call.result &&
    typeof call.result === 'object' &&
    'mode' in call.result &&
    call.result.mode === 'file'
      ? '准备资料原件'
      : (getSkillToolLabel(call.toolName, call.args) ??
        meta?.label ??
        call.toolName)

  const stat = statOf(call)
  const targetTab = meta?.targetTab
  const busy = useAssistantStore((state) => state.runPhase !== 'idle')
  const confirming = useAssistantStore((state) => state.pendingConfirm)

  const confirmationStatus =
    call.state === 'awaiting-confirm' && confirming?.toolName === call.toolName
      ? confirming.status
      : null

  const applying = confirmationStatus === 'applying'

  const visibleState =
    confirmationStatus === 'result' || confirmationStatus === 'error'
      ? confirmationStatus
      : call.state

  const revisionRequested =
    call.result &&
    typeof call.result === 'object' &&
    'revisionRequested' in call.result &&
    call.result.revisionRequested === true

  const canRetry = call.state === 'error' && !isSkillTool(call.toolName)

  const status =
    visibleState === 'call'
      ? 'running'
      : visibleState === 'awaiting-confirm'
        ? 'pending'
        : visibleState === 'error'
          ? 'error'
          : undefined

  const title = applying
    ? `正在${label}`
    : revisionRequested
      ? '已要求修改'
      : {
          call: `正在${label}`,
          'awaiting-confirm': `${label}，等待确认`,
          result: `已${label}`,
          error: `${label}失败`,
          cancelled: `已取消${label}`,
        }[visibleState]

  return (
    <motion.div
      initial={
        reducedMotion || !streaming
          ? false
          : { opacity: 0, transform: 'translateY(8px)' }
      }
      animate={{ opacity: 1, transform: 'translateY(0px)' }}
      transition={{
        duration: reducedMotion ? 0 : DURATION.base,
        ease: EASE.out,
      }}
      tabIndex={-1}
      data-assistant-tool-row
      className='min-w-0 outline-none'
    >
      <TraceCollapsible open={open} onOpenChange={setOpen}>
        <TraceCollapsibleTrigger className='max-w-full py-1'>
          <AnimatedContent
            as='span'
            className='min-w-0'
            animationKey={applying ? 'applying' : visibleState}
          >
            <TraceLine status={applying ? 'running' : status}>
              <TraceIcon>
                {call.state === 'error' ? (
                  <CircleAlert />
                ) : call.state === 'cancelled' ? (
                  <CircleMinus />
                ) : call.state === 'awaiting-confirm' ? (
                  <ShieldQuestion />
                ) : (
                  getToolCategoryIcon(meta?.iconCategory ?? 'general', {
                    showBackground: false,
                    size: 16,
                  })
                )}
              </TraceIcon>
              <TraceTitle>{title}</TraceTitle>
              {stat && (
                <TraceDescription className='text-xs'>
                  <DiffStat
                    additions={stat.additions}
                    deletions={stat.deletions}
                  />
                </TraceDescription>
              )}
            </TraceLine>
          </AnimatedContent>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent>
          <ToolCallDetails call={call} />
        </TraceCollapsibleContent>
      </TraceCollapsible>
      <div className='flex flex-wrap items-center gap-1 pl-6'>
        <AnimatedContent animationKey={canRetry ? 'retry' : 'none'}>
          {canRetry && (
            <Button
              variant='ghost'
              size='sm'
              className='h-7 gap-1 px-2 text-xs text-destructive'
              disabled={busy}
              onClick={(event) => {
                event.currentTarget
                  .closest<HTMLElement>('[data-assistant-tool-row]')
                  ?.focus({ preventScroll: true })

                retryToolCall(call.toolCallId)
              }}
            >
              <RotateCw className='size-3.5' />
              重试
            </Button>
          )}
        </AnimatedContent>
        {targetTab && (
          <Button
            variant='ghost'
            size='sm'
            className='h-7 gap-1 px-2 text-xs text-muted-foreground'
            onClick={() => {
              useAssistantStore.setState({
                canvasOpen: true,
                canvasMobileOpen: true,
              })

              useAssistantStore.getState().requestCanvasTab(targetTab)
            }}
          >
            <PanelRight className='size-3.5' />
            在画布中查看
          </Button>
        )}
      </div>
    </motion.div>
  )
})

function ToolCallDetails({ call }: { call: ToolCallPart }) {
  return (
    <div className='space-y-3 text-xs'>
      <div>
        <p className='mb-1 font-medium text-foreground'>请求内容</p>
        <CodeBlock size='sm'>
          <CodeBlockContent wrap className='max-h-56'>
            {JSON.stringify(call.args, null, 2)}
          </CodeBlockContent>
        </CodeBlock>
      </div>
      {call.result !== undefined && (
        <div>
          <p className='mb-1 font-medium text-foreground'>
            {call.state === 'error' ? '失败原因' : '返回结果'}
          </p>
          <CodeBlock
            size='sm'
            variant={call.state === 'error' ? 'destructive' : 'default'}
          >
            <CodeBlockContent wrap className='max-h-72'>
              {JSON.stringify(call.result, null, 2)}
            </CodeBlockContent>
          </CodeBlock>
        </div>
      )}
    </div>
  )
}

function statOf(
  part: ToolCallPart,
): { additions: number; deletions: number } | null {
  const result = part.result

  const sectionKey = (part.args as { sectionKey?: string } | undefined)
    ?.sectionKey

  if (
    !sectionKey ||
    !result ||
    typeof result !== 'object' ||
    !('before' in result) ||
    !('after' in result)
  )
    return null

  return fieldDiffStat(sectionKey, result.before, result.after)
}
