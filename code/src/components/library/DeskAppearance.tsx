'use client'
import { useEffect, useRef, useState } from 'react'
const KEY = 'pathfinder.library.appearance.v1'
export function DeskAppearance() {
  const ref = useRef<HTMLSelectElement>(null)
  const [mode, setMode] = useState<'light' | 'dark' | ''>('')
  const [message, setMessage] = useState('')
  useEffect(() => {
    try {
      const value = JSON.parse(localStorage.getItem(KEY) ?? 'null')
      if (
        value?.version === 1 &&
        (value.mode === 'light' || value.mode === 'dark')
      ) {
        setMode(value.mode)
        ref.current
          ?.closest<HTMLElement>('.study-desk')
          ?.setAttribute('data-appearance', value.mode)
      }
    } catch {
      /* The shelf defaults to light when preferences are unavailable. */
    }
  }, [])
  function change(mode: 'light' | 'dark' | '') {
    setMode(mode)
    const desk = ref.current?.closest<HTMLElement>('.study-desk')
    if (mode) desk?.setAttribute('data-appearance', mode)
    else desk?.removeAttribute('data-appearance')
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
      <select ref={ref} id="desk-appearance" aria-describedby="desk-appearance-scope" value={mode} onChange={event => {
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
