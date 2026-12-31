import { useConversationList } from '../../hooks/conversation/conversation-reads'
import { useShallow } from 'zustand/react/shallow'
import { PanelRight } from 'lucide-react'
import { preloadNavUser } from '@/app/layout/workspace/account/load-nav-user'
import { AnimatedThemeToggler } from '@/components/ui/animated-theme-toggler'
import { Button } from '@/components/ui/button'
import { SidebarTrigger } from '@/components/ui/sidebar'
import { SnowflakeIcon } from '@/components/ui/snowflake-icon'
import { cn } from '@/lib/utils'
import { useWinterScene } from '../../hooks/use-winter-scene'
import useAssistantStore from '@/modules/assistant/store'
import FeatureGuide from '@/components/onboarding'
import ConversationNavigation from '../conversation-navigation'

export default function ChatHeader({
  guideAccount,
}: {
  guideAccount: string | null
}) {
  const {
    activeConversationId,
    previewResumeId,
    canvasOpen,
    setCanvasOpen,
    setCanvasMobileOpen,
    layoutMode,
    canvasMobileOpen,
  } = useAssistantStore(
    useShallow((state) => ({
      activeConversationId: state.activeConversationId,
      previewResumeId: state.previewResumeId,
      canvasOpen: state.canvasOpen,
      setCanvasOpen: state.setCanvasOpen,
      setCanvasMobileOpen: state.setCanvasMobileOpen,
      layoutMode: state.layoutMode,
      canvasMobileOpen: state.canvasMobileOpen,
    })),
  )

  const { data: conversations = [] } = useConversationList()
  const winter = useWinterScene()
  const isMobile = layoutMode === 'drawer'

  const active = conversations.find(
    (conversation) => conversation.id === activeConversationId,
  )

  const title = active?.title ?? '新对话'

  const canQuote =
    (active?.resumeId || previewResumeId) && !(isMobile && canvasMobileOpen)

  return (
    <header className='flex h-16 shrink-0 items-center gap-2 border-b px-3 sm:px-5'>
      <SidebarTrigger
        aria-label='切换侧边栏'
        onPointerEnter={preloadNavUser}
        onFocus={preloadNavUser}
        onPointerDown={preloadNavUser}
      />
      <div className='min-w-0 flex-1'>
        <ConversationNavigation title={title} />
      </div>
      {winter.available && (
        <Button
          variant='ghost'
          size='icon'
          aria-label='冬日动画'
          aria-pressed={winter.active}
          className={cn(!winter.active && 'text-muted-foreground')}
          onClick={() => winter.setEnabled(!winter.active)}
        >
          <SnowflakeIcon />
        </Button>
      )}
      <AnimatedThemeToggler aria-label='切换主题' />
      <FeatureGuide
        account={canQuote ? guideAccount : null}
        id='assistant-quote'
      >
        <Button
          variant='ghost'
          size='icon-sm'
          className='ml-auto'
          id='assistant-canvas-trigger'
          aria-label={!isMobile && canvasOpen ? '收起画布' : '打开画布'}
          aria-expanded={isMobile ? canvasMobileOpen : canvasOpen}
          onClick={() =>
            isMobile ? setCanvasMobileOpen(true) : setCanvasOpen(!canvasOpen)
          }
        >
          <PanelRight />
        </Button>
      </FeatureGuide>
    </header>
  )
}
