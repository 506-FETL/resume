const preview = document.querySelector<HTMLElement>('.leaf')!
const title = preview.querySelector('h2')!
const opening = preview.querySelector('p')!
const more = preview.querySelector('a')!
let current = document.querySelector<HTMLAnchorElement>('.toc a[aria-current]')!

function read(link: HTMLAnchorElement) {
  if (current === link) return

  current.removeAttribute('aria-current')
  current = link
  link.setAttribute('aria-current', 'true')
  title.textContent = link.dataset.heading ?? link.textContent
  opening.textContent = link.dataset.intro!
  more.setAttribute('href', link.getAttribute('href')!)
}

for (const link of document.querySelectorAll<HTMLAnchorElement>('.toc a')) {
  link.addEventListener('focus', () => read(link))

  link.addEventListener('pointerenter', (event) => {
    if (event.pointerType !== 'touch') read(link)
  })
}

export {}
