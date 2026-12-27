'use client'
import { useEffect, useRef, useState } from 'react'
const KEY = 'pathfinder.library.appearance.v1'
export function DeskAppearance() {
  const ref = useRef<HTMLSelectElement>(null)
  const [message, setMessage] = useState('')
  function apply(mode: 'light' | 'dark' | '') {
    const select = ref.current
    if (!select) return
    select.value = mode
    const desk = select.closest<HTMLElement>('.study-desk')
    if (mode) desk?.setAttribute('data-appearance', mode)
    else desk?.removeAttribute('data-appearance')
  }

  function read() {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null')
      return saved?.version === 1 && (saved.mode === 'light' || saved.mode === 'dark')
        ? saved.mode as 'light' | 'dark' : ''
    } catch {
      return ''
    }
  }

  useEffect(() => {
    const selected = ref.current?.value
    if (selected === 'light' || selected === 'dark') change(selected)
    else apply(read())
    function sync(event: StorageEvent) {
      if (event.key === KEY || event.key === null) {
        apply(read())
        setMessage('')
      }
    }
    function restore(event: PageTransitionEvent) {
      if (event.persisted) apply(read())
    }
    window.addEventListener('storage', sync)
    window.addEventListener('pageshow', restore)
    return () => {
      window.removeEventListener('storage', sync)
      window.removeEventListener('pageshow', restore)
    }
  }, [])

  function change(mode: 'light' | 'dark' | '') {
    apply(mode)
    try {
      if (mode) localStorage.setItem(KEY, JSON.stringify({ version: 1, mode }))
      else localStorage.removeItem(KEY)
      setMessage('')
    } catch {
      setMessage('배경은 바뀌었지만 다음 방문을 위한 설정은 저장하지 못했어요.')
    }
  }
  return (
    <div className="desk-appearance">
      <label htmlFor="desk-appearance">자료 화면 배경</label>
      <select ref={ref} id="desk-appearance" aria-describedby="desk-appearance-scope" defaultValue="" onChange={event => {
        const selected = event.target.value
        change(selected === 'light' || selected === 'dark' ? selected : '')
      }}>
        <option value="">사이트 밝기 따르기</option>
        <option value="light">밝은 배경</option>
        <option value="dark">어두운 배경</option>
      </select>
      <p id="desk-appearance-scope">공부 자료와 기록 화면에서만 적용돼요.</p>
      {message && (
        <span role="status" className="desk-appearance-message">
          {message}
        </span>
      )}
    </div>
  )
}
