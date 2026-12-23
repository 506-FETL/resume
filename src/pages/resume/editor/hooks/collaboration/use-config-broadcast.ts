import type { RefObject } from 'react'
import type { UIAction } from '@/modules/collaboration/contracts/ui'
import type { ResumeAppearanceConfig } from '@/modules/resume/contracts/schema/config/appearance'
import { useEffect, useRef } from 'react'

interface UseConfigBroadcastOptions {
  spacing: ResumeAppearanceConfig['spacing']
  font: ResumeAppearanceConfig['font']
  theme: ResumeAppearanceConfig['theme']
  isApplyingRemote: RefObject<boolean>
  broadcastUIAction: (action: UIAction) => void
}

export function useConfigBroadcast({
  spacing,
  font,
  theme,
  isApplyingRemote,
  broadcastUIAction,
}: UseConfigBroadcastOptions) {
  const previousSpacingRef = useRef(spacing)
  const previousFontRef = useRef(font)
  const previousThemeRef = useRef(theme)

  useEffect(() => {
    if (isApplyingRemote.current) return
    if (
      JSON.stringify(previousSpacingRef.current) !== JSON.stringify(spacing)
    ) {
      previousSpacingRef.current = spacing
      broadcastUIAction({ kind: 'config-spacing', data: spacing })
    }
  }, [spacing, broadcastUIAction, isApplyingRemote])

  useEffect(() => {
    if (isApplyingRemote.current) return
    if (JSON.stringify(previousFontRef.current) !== JSON.stringify(font)) {
      previousFontRef.current = font
      broadcastUIAction({ kind: 'config-font', data: font })
    }
  }, [font, broadcastUIAction, isApplyingRemote])

  useEffect(() => {
    if (isApplyingRemote.current) return
    if (JSON.stringify(previousThemeRef.current) !== JSON.stringify(theme)) {
      previousThemeRef.current = theme
      broadcastUIAction({ kind: 'config-theme', data: theme })
    }
  }, [theme, broadcastUIAction, isApplyingRemote])
}
