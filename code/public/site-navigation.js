(() => {
  const closeOutside = (target) => {
    for (const disclosure of document.querySelectorAll('.ss-disclosure[open]')) {
      if (!disclosure.contains(target)) disclosure.open = false
    }
  }

  document.addEventListener('click', event => closeOutside(event.target))
  document.addEventListener('focusin', event => closeOutside(event.target))
  document.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown' && event.target.matches('.ss-disclosure > summary')) {
      event.preventDefault()
      const menu = event.target.parentElement
      menu.open = true
      menu.querySelector('a')?.focus()
      return
    }
    if (event.key !== 'Escape') return
    const disclosure = event.target.closest?.('.ss-disclosure[open]')
    if (!disclosure) return
    event.preventDefault()
    disclosure.open = false
    disclosure.querySelector('summary')?.focus()
  })
  window.addEventListener('pagehide', () => closeOutside(null))
})()
