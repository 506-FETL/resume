const field = document.querySelector<HTMLInputElement>('.role-search input')!
const clear = document.querySelector<HTMLButtonElement>('.role-search button')!
const preview = document.querySelector<HTMLElement>('.sample-preview')!
const results = document.querySelector<HTMLElement>('#results')!
const rows = [...document.querySelectorAll<HTMLElement>('[data-slug]')]
const groups = [...document.querySelectorAll<HTMLElement>('.job-group')]

const sections = [
  ...document.querySelectorAll<HTMLAnchorElement>('.job-index a'),
]

const excerpts = preview.querySelector('template')!

preview.replaceChildren(excerpts.content)

const snippets = [...preview.querySelectorAll<HTMLElement>('[data-peek]')]
let current: HTMLElement | undefined

function show(row?: HTMLElement) {
  if (row === current) return

  current?.removeAttribute('data-active')
  current = row
  row?.setAttribute('data-active', '')
  preview.hidden = !row

  const category = row?.closest('section')?.id

  for (const link of sections) {
    if (link.textContent === category)
      link.setAttribute('aria-current', 'location')
    else link.removeAttribute('aria-current')
  }

  for (const snippet of snippets)
    snippet.hidden = snippet.dataset.peek !== row?.dataset.slug
}

function filter() {
  const query = field.value.toLowerCase().trim()
  const terms = query.split(/\s+/)

  for (const row of rows) {
    const source = row.dataset.terms!.toLowerCase()

    row.hidden = !terms.every((term) => source.includes(term))
  }

  groups.forEach((group, index) => {
    const count = group.querySelectorAll('li:not([hidden])').length

    group.hidden = !count
    sections[index].hidden = !count
    group.querySelector('h2 span')!.textContent = String(count)
  })

  const matches = rows.filter((row) => !row.hidden)

  results.textContent = query
    ? matches.length
      ? '找到 ' + matches.length + ' 份范例'
      : '没有找到相关范例'
    : ''
  clear.hidden = !field.value
  show(matches[0])
}

for (const row of rows) {
  row.addEventListener('pointerenter', (event) => {
    if (event.pointerType !== 'touch') show(row)
  })

  row.addEventListener('focusin', () => show(row))
}

sections.forEach((link, index) => {
  link.addEventListener('click', () =>
    show(groups[index].querySelector<HTMLElement>('li:not([hidden])')!),
  )
})

field.addEventListener('input', filter)

field.addEventListener('keydown', (event) => {
  if (event.key !== 'ArrowDown' || event.isComposing) return

  event.preventDefault()

  rows
    .find((row) => !row.hidden)
    ?.querySelector('a')
    ?.focus()
})

document.querySelector('#roles')!.addEventListener('keydown', (event) => {
  if (!(event instanceof KeyboardEvent) || !(event.target instanceof Element))
    return

  const item = event.target.closest<HTMLElement>('[data-slug]')

  if (!item || event.altKey || event.ctrlKey || event.metaKey) return
  if (event.key === 'Escape') return field.focus()
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return

  event.preventDefault()

  const visible = rows.filter((row) => !row.hidden)
  const next = visible.indexOf(item) + (event.key === 'ArrowDown' ? 1 : -1)

  if (next < 0) field.focus()
  else visible[next]?.querySelector('a')?.focus()
})

clear.addEventListener('click', () => {
  field.value = ''
  filter()
  field.focus()
})

field.closest('search')!.hidden = false
document.querySelector<HTMLElement>('.role-search>a')!.hidden = true
filter()
window.addEventListener('pageshow', filter)
