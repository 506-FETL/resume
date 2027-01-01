import { memo } from 'react'
import { AppSidebar } from './navigation/app-sidebar'
import { SiteHeader } from './header/site-header'

export const Navigation = memo(AppSidebar)

export const Header = memo(SiteHeader)
