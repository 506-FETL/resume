import { ArrowRight, MessagesSquare } from 'lucide-react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { Link, useLocation } from 'react-router-dom'
import {
  SidebarGroup,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from '@/components/ui/sidebar'
import {
  rememberAssistantReturnPath,
  serializeInternalLocation,
} from '@/routes/assistant/navigation'
import { DURATION } from '@/lib/motion'

export function AssistantEntry() {
  const location = useLocation()
  const reduceMotion = useReducedMotion()
  const from = serializeInternalLocation(location)

  const isActive =
    location.pathname === '/assistant' ||
    location.pathname.startsWith('/assistant/')

  const entry = (
    <SidebarMenuButton
      asChild
      isActive={isActive}
      className='group/assistant h-10 gap-2.5 rounded-lg px-2.5 font-medium transition-colors hover:bg-sidebar-accent data-[active=true]:bg-sidebar-accent'
      style={{ transitionDuration: `${reduceMotion ? 0 : DURATION.base}s` }}
    >
      <Link
        to='/assistant'
        aria-label='AI 助手'
        state={{ from }}
        aria-current={isActive ? 'page' : undefined}
        onClick={() => rememberAssistantReturnPath(from)}
      >
        <MessagesSquare className='size-4' aria-hidden />
        <span className='group-data-[collapsible=icon]:hidden'>AI 助手</span>
        <ArrowRight
          aria-hidden='true'
          className='ml-auto size-3.5 text-muted-foreground opacity-40 transition-opacity group-focus-visible/assistant:opacity-100 group-hover/assistant:opacity-100 group-data-[collapsible=icon]:hidden'
          style={{ transitionDuration: `${reduceMotion ? 0 : DURATION.fast}s` }}
        />
      </Link>
    </SidebarMenuButton>
  )

  return (
    <SidebarGroup className='px-3 pb-2 group-data-[collapsible=icon]:px-2'>
      <SidebarMenu>
        <SidebarMenuItem>{entry}</SidebarMenuItem>
      </SidebarMenu>
    </SidebarGroup>
  )
}
