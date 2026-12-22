import type { PointerEvent as ReactPointerEvent, Ref } from 'react'
import type { ORDERType } from '@/modules/resume/contracts/snapshot'
import { ArrowRightToLine } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { memo, useCallback, useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { PresenceDiv } from '@/components/motion/presence-item'
import { DURATION, EASE } from '@/lib/motion'
import { cn } from '@/lib/utils'
import { CollaborationControls } from '../collaboration/collaboration-controls'
import SidebarEditor from '../sidebar'
import CheckWorkspace from '../check-workspace'
import { CheckModeToggle } from '../check-workspace/mode-toggle'

interface EditPanelProps {
  panelRef?: Ref<HTMLDivElement>
  open: boolean
  activeTabId: ORDERType
  order: ORDERType[]
  visibilityState: Record<string, boolean>
  onActivate: (id: ORDERType) => void
  onClose: () => void
}

// 宽度按屏幕宽度比例存储，大屏小屏自适应；额外用像素上下限兜底避免极端屏幕过窄/过宽
const RATIO_KEY = 'gresume:editor:edit-panel-ratio'
const MIN_RATIO = 0.25
const MAX_RATIO = 0.6
const DEFAULT_RATIO = 0.36
const MIN_PX = 320
const MAX_PX = 820

function clampRatio(ratio: number): number {
  return Math.min(MAX_RATIO, Math.max(MIN_RATIO, ratio))
}

function readStoredRatio(): number {
  try {
    const raw = Number(localStorage.getItem(RATIO_KEY))

    if (raw >= MIN_RATIO && raw <= MAX_RATIO) return raw
  } catch {
    // 存储不可用时用默认比例
  }

  return DEFAULT_RATIO
}

// 比例 → 实际像素宽度（带像素兜底）
function ratioToWidth(ratio: number): number {
  const vw = typeof window === 'undefined' ? 1280 : window.innerWidth

  return Math.min(MAX_PX, Math.max(MIN_PX, Math.round(vw * ratio)))
}

/**
 * 桌面右侧常驻编辑侧栏：整体高度撑满、自身不滚动，仅表单区内部滚动；
 * 左边缘可拖拽调整宽度（占屏幕宽度比例，随屏幕自适应，localStorage 记忆比例）。
 * 桌面与移动端抽屉使用同一套逐条编辑表单。
 *
 * 动效：进出动画作用于 width（0↔W）+ opacity，而非 transform——因为编辑栏与渲染区是 flex 兄弟、
 * 渲染区 flex-1，动 width 时渲染区靠 flex 自然平滑跟随移动。内层用固定宽度承载内容并由外层 overflow-hidden
 * 裁剪，避免动画期间 @container 断点抖动导致栅格列数跳变；拖拽调宽时过渡时长置 0 保证跟手。
 */
function EditPanel({
  panelRef,
  open,
  activeTabId,
  order,
  visibilityState,
  onActivate,
  onClose,
}: EditPanelProps) {
  const reduceMotion = useReducedMotion()
  const [ratio, setRatio] = useState(readStoredRatio)
  const [width, setWidth] = useState(() => ratioToWidth(readStoredRatio()))
  // 拖拽调宽期间关闭 width 过渡，保证跟手不卡
  const [isResizing, setIsResizing] = useState(false)
  const draggingRef = useRef(false)

  // 屏幕尺寸变化时按比例重算像素宽度
  useEffect(() => {
    const onResize = () => setWidth(ratioToWidth(ratio))

    window.addEventListener('resize', onResize)

    return () => window.removeEventListener('resize', onResize)
  }, [ratio])

  const onHandlePointerDown = (event: ReactPointerEvent) => {
    event.preventDefault()
    draggingRef.current = true
    setIsResizing(true)
    event.currentTarget.setPointerCapture(event.pointerId)
    document.body.style.userSelect = 'none'
  }

  const onHandlePointerMove = (event: ReactPointerEvent) => {
    if (!draggingRef.current) return

    // 侧栏在右侧：宽度 = 窗口右边缘 - 指针 X，向左拖变宽；换算成比例存储
    const nextWidth = window.innerWidth - event.clientX
    const nextRatio = clampRatio(nextWidth / window.innerWidth)

    setRatio(nextRatio)
    setWidth(ratioToWidth(nextRatio))
  }

  const onHandlePointerUp = (event: ReactPointerEvent) => {
    if (!draggingRef.current) return

    draggingRef.current = false
    setIsResizing(false)
    event.currentTarget.releasePointerCapture(event.pointerId)
    document.body.style.userSelect = ''
  }

  const persistRatio = useCallback(() => {
    try {
      localStorage.setItem(RATIO_KEY, String(ratio))
    } catch {
      // 忽略存储失败
    }
  }, [ratio])

  useEffect(() => {
    return () => {
      document.body.style.userSelect = ''
    }
  }, [])

  const widthTransition =
    reduceMotion || isResizing
      ? { duration: 0 }
      : { duration: DURATION.slow, ease: EASE.out }

  return (
    <AnimatePresence initial={false}>
      {open && (
        <PresenceDiv
          ref={panelRef}
          key='edit-panel'
          role='complementary'
          aria-label='简历编辑栏'
          initial={reduceMotion ? false : { width: 0, opacity: 0 }}
          animate={{ width, opacity: 1 }}
          exit={{
            width: 0,
            opacity: 0,
            transition: {
              duration: reduceMotion ? 0 : DURATION.fast,
              ease: EASE.in,
            },
          }}
          transition={{
            width: widthTransition,
            opacity: {
              duration: reduceMotion ? 0 : DURATION.base,
              ease: EASE.out,
            },
          }}
          className='relative flex h-full min-h-0 shrink-0 flex-col overflow-hidden border-l bg-background'
        >
          {/* 内层固定宽度：动画期间内容一次性按目标宽度布局，由外层裁剪呈现，避免 @container 列数跳变 */}
          <div
            data-editor-panel-content
            style={{ width }}
            className='@container/editor-panel flex h-full min-h-0 flex-col'
          >
            {/* 左边缘拖拽手柄：调整宽度比例 */}
            <div
              role='separator'
              aria-orientation='vertical'
              aria-label='拖拽调整编辑栏宽度'
              tabIndex={0}
              aria-valuenow={Math.round(ratio * 100)}
              aria-valuemin={25}
              aria-valuemax={60}
              onKeyDown={(event) => {
                if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')
                  return

                event.preventDefault()

                const next = clampRatio(
                  ratio + (event.key === 'ArrowLeft' ? 0.025 : -0.025),
                )

                setRatio(next)
                setWidth(ratioToWidth(next))

                try {
                  localStorage.setItem(RATIO_KEY, String(next))
                } catch {
                  /* 浏览器可能禁用存储 */
                }
              }}
              onPointerDown={onHandlePointerDown}
              onPointerMove={onHandlePointerMove}
              onPointerUp={onHandlePointerUp}
              onLostPointerCapture={persistRatio}
              className={cn(
                'absolute left-0 top-0 z-10 h-full w-1.5 -translate-x-1/2 cursor-col-resize',
                'transition-colors focus-visible:bg-ring hover:bg-primary/30 active:bg-primary/40',
              )}
            />

            <CheckWorkspace
              header={
                <div className='shrink-0 border-b'>
                  <CollaborationControls
                    plain
                    actions={<CheckModeToggle />}
                    headingAction={
                      <Button
                        variant='ghost'
                        size='icon-sm'
                        aria-label='收起编辑栏'
                        onClick={onClose}
                      >
                        <ArrowRightToLine className='size-4' />
                      </Button>
                    }
                  />
                </div>
              }
            >
              <div className='@container/panel flex min-h-0 flex-1 flex-col overflow-hidden'>
                <SidebarEditor
                  activeTabId={activeTabId}
                  order={order}
                  visibilityState={visibilityState}
                  onUpdateActiveTabId={onActivate}
                />
              </div>
            </CheckWorkspace>
          </div>
        </PresenceDiv>
      )}
    </AnimatePresence>
  )
}

export default memo(EditPanel)
