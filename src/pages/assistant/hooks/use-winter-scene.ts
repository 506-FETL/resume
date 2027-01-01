import { useState } from 'react'
import { isWinterSeason } from '@/modules/assistant/store/preferences/winter-season'
import useAssistantStore from '@/modules/assistant/store'

export function useWinterScene() {
  const enabled = useAssistantStore((state) => state.winterScene)
  const setEnabled = useAssistantStore((state) => state.setWinterScene)
  const [available] = useState(() => isWinterSeason())

  return { available, active: available && enabled, setEnabled }
}
