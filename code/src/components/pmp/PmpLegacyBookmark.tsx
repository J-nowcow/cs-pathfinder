'use client'

import { useEffect } from 'react'
import { legacyPmpTarget } from '@/lib/pmp/routes'

export function PmpLegacyBookmark({ routes }: { routes: Record<string, string> }) {
  useEffect(() => {
    const follow = () => {
      if (location.pathname !== '/learn/pmp') return
      const target = legacyPmpTarget(location.hash, routes)
      if (!target) return
      const destination = new URL(target, location.origin)
      destination.search = location.search
      if (destination.pathname === location.pathname) {
        location.replace(destination.href)
        return
      }
      // Replace the fragment entry explicitly before loading the canonical document.
      history.replaceState(null, '', destination.href)
      location.reload()
    }
    follow()
    window.addEventListener('hashchange', follow)
    window.addEventListener('pageshow', follow)
    return () => {
      window.removeEventListener('hashchange', follow)
      window.removeEventListener('pageshow', follow)
    }
  }, [routes])
  return null
}
