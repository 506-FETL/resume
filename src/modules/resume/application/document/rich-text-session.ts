// 编辑器独占当前稿。历史、助手和优化入口无需加载编辑器即可切断写入。
interface RichTextSession {
  resumeId: string
  flush: () => void
  disconnect: () => void
  end: (restore: boolean) => Promise<void>
}

let active: RichTextSession | undefined

export function registerRichTextSession(session: RichTextSession) {
  active = session

  return () => {
    if (active === session) active = undefined
  }
}

export function currentRichTextSession(resumeId: string | null) {
  return active?.resumeId === resumeId ? active : undefined
}

export function flushRichTextMirror() {
  active?.flush()
}
