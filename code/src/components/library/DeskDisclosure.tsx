'use client'

import { useEffect, useRef, type ReactNode } from 'react'
import { usePathname } from 'next/navigation'

export function DeskDisclosure({ label, className, children }: {
  label: string
  className: string
  children: ReactNode
}) {
  const root = useRef<HTMLDetailsElement>(null)
  const pathname = usePathname()

  useEffect(() => {
    const close = (event: PointerEvent) => {
      if (root.current && !root.current.contains(event.target as Node)) root.current.open = false
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [])
  useEffect(() => {
    if (root.current) root.current.open = false
  }, [pathname])

  return (
    <details className={className} ref={root} onKeyDown={event => {
      if (event.key !== 'Escape' || !root.current?.open) return
      root.current.open = false
      root.current.querySelector('summary')?.focus()
      event.preventDefault()
    }}>
      <summary>{label}</summary>
      {children}
    </details>
  )
}
