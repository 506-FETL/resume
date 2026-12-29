import { backgroundFailure } from '@/lib/diagnostics'
import { toast } from 'sonner'
import { pendingCount } from './analysis-rules/suggestions'
import type { AdvancedToolKey } from '@/modules/optimization/ui/tools/types'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { TabsContent } from '@/components/ui/tabs'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { cn } from '@/lib/utils'
import useAtsStore from '../../store'
import {
  formatToolError,
  TOOL_DEFINITIONS,
} from '@/modules/optimization/ui/tools/config'
import { AdvancedToolsModal } from './presentation/modal'
import { useJobContextStore } from '@/modules/tracker/store/job-context'
import {
  AtsPreviewTool,
  FormatterTool,
  JobDescriptionTool,
  ToolSkeleton,
} from './tool-modules'
import { ToolCard } from '@/modules/optimization/ui/tools/tool-card'

const toolContents = {
  'ats-preview': AtsPreviewTool,
  formatter: FormatterTool,
  'job-description': JobDescriptionTool,
}

export default function AdvancedTools() {
  const currentAtsConfig = useAtsStore((s) => s.currentAtsConfig)
  const id = useAtsStore((s) => s.selectedResumeId)
  const source = useAtsStore((s) => s.selectedResumeType)
  const option = useAtsStore((s) => s.selectedResumeOption)
  const loadingReport = useAtsStore((s) => s.loading)
  const reportError = useAtsStore((s) => s.loadError)
  const activeTool = useAtsStore((s) => s.advancedToolActiveTool)
  const open = useAtsStore((s) => s.advancedToolOpen)
  const loading = useAtsStore((s) => s.advancedToolLoadingContext)
  const cached = useAtsStore((s) => s.advancedToolResumeContext)
  const setActiveTool = useAtsStore((s) => s.setAdvancedToolActiveTool)
  const setOpen = useAtsStore((s) => s.setAdvancedToolOpen)
  const setLoading = useAtsStore((s) => s.setAdvancedToolLoadingContext)
  const setContext = useAtsStore((s) => s.setAdvancedToolResumeContext)
  const requestRef = useRef(0)
  const [opener, setOpener] = useState<HTMLElement | null>(null)
  const [visited, setVisited] = useState<AdvancedToolKey[]>([])
  const [error, setError] = useState<string | null>(null)
  const [initialJd, setInitialJd] = useState<Promise<string>>()
  const reduced = useReducedMotion()

  useEffect(
    () => () => {
      setOpen(false)
      setLoading(false)
      requestRef.current++
    },
    [id, source, setOpen, setLoading],
  )

  if (!id || !source) return null

  const resume = option?.resume_id === id ? option : null
  const report = currentAtsConfig?.resume_id === id ? currentAtsConfig : null

  const context =
    cached?.resumeId === id && cached.resumeType === source ? cached : null

  const pending = report && pendingCount(report.findings)

  const detail =
    pending !== null
      ? pending
        ? `有 ${pending} 条建议待核对`
        : '没有待处理的建议'
      : loadingReport
        ? '正在读取检测报告'
        : reportError
          ? '检测报告读取失败'
          : '检测简历后可用'

  async function loadContext(force = false) {
    const current = ++requestRef.current

    setError(null)
    setLoading(true)

    try {
      const loaded = await useAtsStore
        .getState()
        .loadAdvancedToolContext(resume?.updated_at ?? '', force)

      if (force && loaded && current === requestRef.current)
        toast.success('已刷新简历')
    } catch (error) {
      if (current === requestRef.current) setError(formatToolError(error))
    } finally {
      if (current === requestRef.current) setLoading(false)
    }
  }

  function select(tool: AdvancedToolKey, element?: HTMLButtonElement) {
    const first = Boolean(element) || !visited.includes(tool)

    if (element) {
      setOpener(element)
      setVisited([tool])
      setOpen(true)
    } else if (first) setVisited([...visited, tool])

    setActiveTool(tool)
    toolContents[tool].preload().catch(backgroundFailure.script)

    if (tool === 'job-description' && first) {
      const job = useJobContextStore.getState().context

      if (
        job &&
        job.id === new URLSearchParams(window.location.search).get('jobId') &&
        job.resumeId === id &&
        job.jdText === undefined
      ) {
        const description = import('@/modules/tracker/flows/job-context').then(
          ({ readJobContextDescription }) => readJobContextDescription(job),
        )

        description.catch(backgroundFailure.request)
        setInitialJd(description)
      } else setInitialJd(undefined)
    }

    if (tool === 'formatter' && !report && !loadingReport) return
    if (element || (!loading && !context)) loadContext()
  }

  function handleOpenChange(next: boolean) {
    setOpen(next)

    if (!next) {
      requestRef.current++
      setLoading(false)
      setError(null)
    }
  }

  function showDetection() {
    const target = document.getElementById('optimize-start-analysis')

    if (target) {
      setOpener(target)
      target.scrollIntoView({ block: 'center' })
    }

    handleOpenChange(false)
  }

  function renderTool(key: AdvancedToolKey) {
    if (key === 'job-description' && id && source)
      return (
        <JobDescriptionTool
          loadFailed={Boolean(error)}
          initialJobDescription={initialJd}
          resumeId={id}
          resumeType={source}
          resume={context?.resume}
        />
      )

    if (key === 'formatter' && !report) {
      if (loadingReport) return <ToolSkeleton tool={key} />

      return (
        <div className='m-auto max-w-sm space-y-4 p-6 text-center'>
          <h3 className='text-lg font-semibold'>
            {reportError ? '暂时无法读取检测报告' : '这份简历还没有检测报告'}
          </h3>
          {reportError ? (
            <Button
              onClick={() => {
                useAtsStore.getState().reloadCurrentReport()
                loadContext()
              }}
            >
              重新加载
            </Button>
          ) : (
            <Button onClick={showDetection}>前往检测</Button>
          )}
        </div>
      )
    }

    if (!context) return error ? null : <ToolSkeleton tool={key} />

    if (key === 'formatter')
      return (
        <FormatterTool
          key={report?.id}
          resumeContext={context}
          onResumeUpdated={setContext}
        />
      )
    if (key === 'ats-preview') return <AtsPreviewTool resumeContext={context} />

    return null
  }

  return (
    <>
      <section className='min-w-0 @container' aria-label='简历工具'>
        <h2 className='sr-only'>简历工具</h2>
        <div className='grid grid-cols-3 items-center gap-x-1 @[36rem]:flex @[36rem]:justify-end @[40rem]:gap-x-2'>
          {TOOL_DEFINITIONS.map((tool) => (
            <ToolCard
              key={tool.key}
              tool={tool}
              pending={
                tool.key === 'formatter' ? (pending ?? undefined) : undefined
              }
              detail={tool.key === 'formatter' ? detail : undefined}
              onOpen={(element) => select(tool.key, element)}
            />
          ))}
        </div>
      </section>
      {activeTool && (
        <AdvancedToolsModal
          offline={source === 'offline'}
          activeTool={activeTool}
          open={open}
          opener={opener}
          onSelect={select}
          onOpenChange={handleOpenChange}
          name={resume?.display_name || undefined}
          refreshing={loading}
          onRefresh={() => loadContext(true)}
        >
          {error && (
            <div
              role='alert'
              className='flex items-center justify-between gap-2 bg-destructive/5 px-4 py-2 text-sm text-destructive'
            >
              <span>
                {context
                  ? '刷新失败，已保留上次读取的内容。'
                  : '无法读取简历。'}
                {error}
              </span>
              <Button
                variant='outline'
                size='sm'
                onClick={() => loadContext(true)}
              >
                重试
              </Button>
            </div>
          )}
          {visited.map((key) => (
            <TabsContent
              key={source + id + key}
              value={key}
              forceMount
              className={cn(
                'flex min-h-0 min-w-0 flex-col data-[state=inactive]:hidden',
                !reduced &&
                  'data-[state=active]:animate-in data-[state=active]:fade-in duration-(--ui-motion-base)',
              )}
            >
              {renderTool(key)}
            </TabsContent>
          ))}
        </AdvancedToolsModal>
      )}
    </>
  )
}
