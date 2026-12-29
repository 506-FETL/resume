import { backgroundFailure } from '@/lib/diagnostics'

export function bindOpening(container: HTMLElement) {
  let queued: HTMLButtonElement | undefined
  const events = new AbortController()
  const options = { signal: events.signal }

  // 原生 click 需要按下和抬起命中同一节点。只在实际按压期间推迟替换首屏。
  let cancelled: Element | undefined

  let press:
    | {
        button: Element
        released?: boolean
        key: number | 'space'
        done: Promise<void>
        finish: () => void
      }
    | undefined

  function endPress() {
    press?.finish()
    press = undefined
  }

  function cancelPress() {
    if (!press) return

    cancelled = press.button
    endPress()
  }

  function beginPress(target: EventTarget | null, key: number | 'space') {
    if (!(target instanceof Element) || press) return

    cancelled = undefined

    const button = target.closest('button[data-create-entry]:enabled')

    if (!button) return

    let finish!: () => void

    const done = new Promise<void>((resolve) => {
      finish = resolve
    })

    press = { button, key, done, finish }
  }

  function release(key: number | 'space') {
    const active = press

    if (!active || active.key !== key) return

    active.released = true

    // 松开后可能没有 click（例如拖出按钮）。让原生事件先处理，再解除等待。
    setTimeout(() => {
      if (press === active) endPress()
    }, 0)
  }

  container.addEventListener(
    'pointerdown',
    (event) => {
      if (event.isPrimary && event.button === 0)
        beginPress(event.target, event.pointerId)
    },
    options,
  )

  container.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Enter') cancelled = undefined
      if (event.key === ' ' && !event.repeat) beginPress(event.target, 'space')
    },
    options,
  )

  document.addEventListener(
    'pointerup',
    (event) => release(event.pointerId),
    options,
  )

  document.addEventListener(
    'keyup',
    (event) => {
      if (event.key === ' ') release('space')
    },
    options,
  )

  function lost(event: PointerEvent) {
    if (press?.key === event.pointerId && !press.released) cancelPress()
  }

  document.addEventListener('pointercancel', cancelPress, options)
  document.addEventListener('pointerleave', lost, options)
  document.addEventListener('lostpointercapture', lost, options)

  container.addEventListener('scroll', cancelPress, {
    ...options,
    capture: true,
  })

  window.addEventListener('blur', cancel, options)
  window.addEventListener('popstate', cancel, options)
  document.addEventListener('visibilitychange', cancel, options)

  function cancel() {
    cancelPress()
    queued?.removeAttribute('aria-busy')
    queued?.classList.remove('opacity-60')
    queued = undefined
  }

  container.addEventListener(
    'click',
    (e) => {
      if (!(e.target instanceof Element)) return

      const button = e.target.closest<HTMLButtonElement>(
        'button[data-create-entry]',
      )

      if (!button) return

      if (button === cancelled) return

      endPress()

      if (button === queued) return

      cancel()
      button.focus({ preventScroll: true })
      queued = button

      // 与正式页的创建入口同步准备弹窗和内容，避免接管后再等一轮网络。
      import('@/modules/resume/creation').catch(backgroundFailure.script)

      import('@/modules/resume/creation/components/creation-content').catch(
        () => {},
      )

      button.setAttribute('aria-busy', 'true')
      button.classList.add('opacity-60')
    },
    options,
  )

  container.addEventListener(
    'focusout',
    (event) => {
      // WebKit 鼠标按下会把按钮焦点暂时交给外层滚动区，仍由抬起位置决定点击。
      if (
        press &&
        press.key !== 'space' &&
        event.relatedTarget instanceof Element &&
        event.relatedTarget.contains(press.button)
      )
        return

      if (event.target === queued || event.target === press?.button) cancel()
    },
    options,
  )

  document.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Escape') cancel()
    },
    options,
  )

  function takeOver() {
    endPress()
    events.abort()

    const active = document.activeElement
    const entry = active instanceof HTMLElement && active.dataset.createEntry

    const href =
      active instanceof HTMLAnchorElement && active.getAttribute('href')

    const scroll = container.querySelector('[data-opening-scroll]')?.scrollTop

    const listScroll = container.querySelector(
      '.resume-library-scroll',
    )?.scrollTop

    return () => {
      const target = entry
        ? container.querySelector<HTMLButtonElement>(
            `[data-create-entry="${CSS.escape(entry)}"]`,
          )
        : href
          ? container.querySelector<HTMLAnchorElement>(
              `a[href="${CSS.escape(href)}"]`,
            )
          : null

      if (scroll)
        container.querySelector('[data-route-viewport]')?.scrollTo(0, scroll)
      if (listScroll)
        container
          .querySelector('.resume-library-scroll')
          ?.scrollTo(0, listScroll)

      target?.focus({ preventScroll: true })

      if (queued && queued === active) target?.click()
    }
  }

  return Object.assign(takeOver, { waitForPress: () => press?.done })
}
