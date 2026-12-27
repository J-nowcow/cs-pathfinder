(() => {
  const root = document.documentElement
  const preference = matchMedia('(prefers-color-scheme: dark)')
  const key = 'csqt.theme'
  let selected

  function read() {
    try {
      const saved = localStorage.getItem(key)
      return saved === 'dark' || saved === 'light' ? saved : undefined
    } catch {
      return selected
    }
  }

  function apply() {
    const theme = selected ?? (preference.matches ? 'dark' : 'light')
    root.dataset.theme = theme
    const color = theme === 'dark' ? '#12192a' : '#f4f6fb'
    for (const meta of document.querySelectorAll('meta[name="theme-color"]')) {
      meta.content = color
      meta.removeAttribute('media')
    }
    for (const button of document.querySelectorAll('[data-static-theme]')) {
      button.setAttribute('aria-pressed', String(theme === 'dark'))
    }
    window.dispatchEvent(new Event('starskein:theme'))
  }

  function refresh() {
    selected = read()
    apply()
  }

  refresh()
  document.addEventListener('DOMContentLoaded', apply, { once: true })
  window.addEventListener('pageshow', event => { if (event.persisted) refresh() })
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) refresh()
  })
  preference.addEventListener('change', apply)
  document.addEventListener('click', event => {
    if (!event.target.closest?.('[data-site-theme]')) return
    selected = root.dataset.theme === 'dark' ? 'light' : 'dark'
    try { localStorage.setItem(key, selected) } catch { /* The current page still changes. */ }
    apply()
  })
})()
