import type { ReactNode } from 'react'
import { ArrowUpRight } from 'lucide-react'

function OrbitMark() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 52 43"
      width="28"
      height="23"
      fill="none"
      stroke="currentColor"
      strokeWidth="3.35"
      strokeLinecap="round"
    >
      <circle cx="26" cy="21.5" r="17.3" />
      <path d="M39 9C57 5 53 14 30 25S-4 34 9 22" stroke="#00625F" />
      <circle cx="14" cy="36" r="2.6" fill="#008480" stroke="none" />
    </svg>
  )
}

export function Chrome({
  children,
  className = '',
  leading,
  reset,
}: {
  children: ReactNode
  className?: string
  leading?: ReactNode
  reset?: () => void
}) {
  const cases =
    location.protocol === 'file:' ? './Orbit.html#/cases' : 'http://127.0.0.1:56174/orbit/paths#/cases'
  const brand = (
    <>
      <OrbitMark />
      Orbit
    </>
  )
  return (
    <header className={`orbit-header ${className}`}>
      <div className="orbit-identity">
        {leading}
        {reset ? (
          <button className="orbit-brand" aria-label="항구 초기화" onClick={reset}>
            {brand}
          </button>
        ) : (
          <span className="orbit-brand">{brand}</span>
        )}
        <a
          className="orbit-cases"
          href={cases}
          target="_blank"
          rel="noopener"
          aria-label="사건 목록 (새 탭)"
        >
          사건 목록 <ArrowUpRight aria-hidden="true" />
        </a>
      </div>
      {children}
    </header>
  )
}
