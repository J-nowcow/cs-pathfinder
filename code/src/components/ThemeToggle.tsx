'use client'

import { useSyncExternalStore } from 'react'
import navigation from '../../site-navigation.json'

function subscribe(update: () => void) {
  window.addEventListener('starskein:theme', update)
  return () => window.removeEventListener('starskein:theme', update)
}

export function ThemeToggle() {
  const dark = useSyncExternalStore(
    subscribe,
    () => document.documentElement.dataset.theme === 'dark',
    () => false,
  )
  return <button type="button" data-site-theme suppressHydrationWarning className="ss-theme-button"
    aria-label={navigation.theme} title={navigation.theme} aria-pressed={dark} />
}
