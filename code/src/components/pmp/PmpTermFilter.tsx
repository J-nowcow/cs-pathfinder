'use client'

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { pmpTermQueryFromHash } from '@/lib/pmp/routes'

export function PmpTermFilter({ children }: { children: ReactNode }) {
  const entries = useRef<HTMLDListElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [count, setCount] = useState<number>()

  const filterTerms = useCallback((value: string) => {
    const term = value.trim().normalize('NFC').toLowerCase()
    let visible = 0
    for (const row of entries.current?.children ?? []) {
      if (!(row instanceof HTMLElement)) continue
      const name = row.querySelector('dt')?.textContent ?? ''
      const meaning = row.querySelector('dd > p')?.textContent ?? ''
      row.hidden = !`${name} ${meaning}`.normalize('NFC').toLowerCase().includes(term)
      if (!row.hidden) visible++
    }
    setCount(visible)
  }, [])

  useEffect(() => {
    function followBookmark() {
      const fragment = location.hash
      const value = pmpTermQueryFromHash(fragment) ?? ''
      if (input.current) input.current.value = value
      filterTerms(value)
      if (fragment.startsWith('#pmp-term-')) {
        try {
          document.getElementById(decodeURIComponent(fragment.slice(1)))?.scrollIntoView()
        } catch {
          // Keep the list visible for malformed bookmarks.
        }
      }
    }
    if (input.current?.value) filterTerms(input.current.value)
    else followBookmark()
    window.addEventListener('hashchange', followBookmark)
    return () => window.removeEventListener('hashchange', followBookmark)
  }, [filterTerms])

  return <>
    <div className="pmp-term-filter">
      <label htmlFor="pmp-term-search">용어 이름이나 뜻</label>
      <input id="pmp-term-search" type="search" ref={input} maxLength={80}
        onInput={(event) => filterTerms(event.currentTarget.value)} />
      <p role="status">{count === undefined ? '' : count === 0 ? '일치하는 용어가 없어요.' : `${count}개 용어`}</p>
    </div>
    <dl className="pmp-glossary" ref={entries}>{children}</dl>
  </>
}
