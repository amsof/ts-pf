/**
 * The one script: the copy buttons, which are hidden until it runs. It reads
 * text and never writes HTML.
 */
export const COPY_SCRIPT = `const status = document.createElement('p')
status.className = 'unseen'
status.setAttribute('role', 'status')
document.body.append(status)

for (const button of document.querySelectorAll('button.copy')) {
  const label = button.textContent
  let timer
  button.hidden = false
  button.addEventListener('click', async () => {
    const code = button.closest('figure')?.querySelector('code')
    let done = 'Copied'
    try {
      await navigator.clipboard.writeText(button.dataset.copy ?? code.textContent)
    } catch {
      // No clipboard without https, or not allowed: ready for the keyboard.
      if (code) getSelection().selectAllChildren(code)
      done = code ? 'Selected' : 'Not copied'
    }
    button.textContent = done
    status.textContent = done
    clearTimeout(timer)
    timer = setTimeout(() => {
      button.textContent = label
      status.textContent = ''
    }, 1500)
  })
}
`
