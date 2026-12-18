export function bindOpening(container: HTMLElement) {
  let queued: HTMLButtonElement | undefined
  const events = new AbortController()
  const options = { signal: events.signal }

  function cancel() {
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

      if (button === queued) return

      cancel()
      button.focus({ preventScroll: true })
      queued = button

      // 与正式页的创建入口同步准备弹窗和内容，避免接管后再等一轮网络。
      import('@/features/resume-creation').catch(() => {})

      import('@/features/resume-creation/components/creation-content').catch(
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
      if (event.target === queued) cancel()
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

  return () => {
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
}
