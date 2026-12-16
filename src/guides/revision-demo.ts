const controls = document.querySelector<HTMLElement>('.turnbuttons')!
const [back, next] = controls.querySelectorAll('button')
const draft = document.querySelectorAll<HTMLElement>('[data-draft]')
const turns = document.querySelectorAll<HTMLElement>('[data-next]')
const counter = controls.querySelector('em')!
let step = 0

function show(index: number) {
  step = index

  turns.forEach((turn, i) => {
    turn.hidden = i !== step
    draft[i].hidden = i !== step
  })

  counter.textContent = step + 1 + ' / ' + turns.length
  next.setAttribute('aria-label', turns[step].dataset.next!)

  if (!step && document.activeElement === back)
    next.focus({ preventScroll: true })

  back.disabled = !step
}

back.addEventListener('click', () => show(step - 1))
next.addEventListener('click', () => show((step + 1) % turns.length))
show(0)
controls.hidden = false

export {}
