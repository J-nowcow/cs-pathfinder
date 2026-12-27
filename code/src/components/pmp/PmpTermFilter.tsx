'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { pmpTermQueryFromHash } from '@/lib/pmp/routes'

export function PmpTermFilter({ children }: { children: ReactNode }) {
  const entries = useRef<HTMLDListElement>(null)
  const [query, setQuery] = useState('')
  const [count, setCount] = useState<number>()

  useEffect(() => {
    function followBookmark() {
      const fragment = location.hash
      setQuery(pmpTermQueryFromHash(fragment) ?? '')
      if (fragment.startsWith('#pmp-term-')) {
        try {
          document.getElementById(decodeURIComponent(fragment.slice(1)))?.scrollIntoView()
        } catch {
          // Keep the list visible for malformed bookmarks.
        }
      }
    }
    followBookmark()
    window.addEventListener('hashchange', followBookmark)
    return () => window.removeEventListener('hashchange', followBookmark)
  }, [])

  useEffect(() => {
    const term = query.trim().normalize('NFC').toLowerCase()
    let visible = 0
    for (const row of entries.current?.children ?? []) {
      if (!(row instanceof HTMLElement)) continue
      const name = row.querySelector('dt')?.textContent ?? ''
      const meaning = row.querySelector('dd > p')?.textContent ?? ''
      row.hidden = !`${name} ${meaning}`.normalize('NFC').toLowerCase().includes(term)
      if (!row.hidden) visible++
    }
    setCount(visible)
    if (!term && location.hash.startsWith('#pmp-term-')) {
      try {
        document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView()
      } catch {
        // Keep the list visible for malformed bookmarks.
      }
    }
  }, [query])

  return <>
    <div className="pmp-term-filter">
      <label htmlFor="pmp-term-search">용어 이름이나 뜻</label>
      <input id="pmp-term-search" type="search" value={query} maxLength={80}
        onChange={(event) => setQuery(event.target.value)} />
      <p role="status">{count === undefined ? '' : count === 0 ? '일치하는 용어가 없어요.' : `${count}개 용어`}</p>
    </div>
    <dl className="pmp-glossary" ref={entries}>{children}</dl>
  </>
}
