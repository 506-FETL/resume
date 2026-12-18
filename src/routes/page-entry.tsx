import type { ComponentType } from 'react'
import { useLocation } from 'react-router-dom'
import { RouteSkeleton } from '@/components/route-skeleton'
import { usePreloadedComponent } from '@/hooks/use-preloaded-component'
import { preloadComponent } from '@/lib/preload-component'
import useUserStore from '@/store/user'

export function createPageEntry(
  source:
    | (() => Promise<{ default: ComponentType }>)
    | ReturnType<typeof preloadComponent<ComponentType>>,
) {
  const page = typeof source === 'function' ? preloadComponent(source) : source

  function OpeningPage() {
    const location = useLocation()
    const guest = useUserStore((state) => state.authStatus === 'anonymous')

    return (
      <RouteSkeleton
        pathname={location.pathname}
        location={location}
        guest={guest}
      />
    )
  }

  return function PageEntry() {
    const Page = usePreloadedComponent(page)

    return Page ? <Page /> : <OpeningPage />
  }
}
