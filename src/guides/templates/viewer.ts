const viewer = document.querySelector<HTMLDialogElement>('#paper-viewer')!
const closeButton = viewer.querySelector<HTMLButtonElement>('.viewer-close')!
const scale = viewer.querySelector<HTMLButtonElement>('.viewer-scale')!
const paper = viewer.querySelector<HTMLElement>('.viewer-scroll')!

function resize(expanded: boolean) {
  paper.classList.toggle('expanded', expanded)
  scale.setAttribute('aria-label', expanded ? '适应宽度' : '放大')
  paper.scrollTo(0, 0)
}

// 无脚本时保留原生 popover。增强后由模态对话框管理焦点和 Escape。
for (const button of document.querySelectorAll<HTMLButtonElement>(
  'figure [popovertarget]',
)) {
  button.addEventListener('click', (event) => {
    event.preventDefault()
    button.focus({ preventScroll: true })
    viewer.showModal()
    resize(false)
    closeButton.focus({ preventScroll: true })
  })
}

closeButton.addEventListener('click', (event) => {
  event.preventDefault()
  viewer.close()
})

viewer.addEventListener('click', (event) => {
  if (event.target === viewer || event.target === paper) viewer.close()
})

scale.addEventListener('click', () =>
  resize(!paper.classList.contains('expanded')),
)

scale.hidden = false

export {}
