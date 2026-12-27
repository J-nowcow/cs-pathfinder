'use client'

import { useEffect, useState } from 'react'
import { publicReturnHref, returnPathFromAccountFragment, validatedReturnPath } from '@/lib/account-return'
import { PREVIOUS_SITE_ORIGIN } from '@/lib/site'

const pendingKey = 'starskein.account-return'
const maxWait = 15 * 60 * 1000

// The original OAuth callback stays /me. Only a sign-in from the account card can leave this tab a return path.
export function rememberAccountReturn() {
  if (location.origin !== PREVIOUS_SITE_ORIGIN) return
  const target = validatedReturnPath(history.state?.accountReturn)
  if (!target) return
  try {
    sessionStorage.setItem(pendingKey, JSON.stringify({ target, expires: Date.now() + maxWait }))
  } catch {
    // This visit can still present the explicit return link.
  }
}

function consumePendingReturn() {
  try {
    const raw = sessionStorage.getItem(pendingKey)
    sessionStorage.removeItem(pendingKey)
    const pending = raw ? JSON.parse(raw) : null
    const now = Date.now()
    return pending?.expires >= now && pending.expires <= now + maxWait
      ? validatedReturnPath(pending.target)
      : null
  } catch {
    return null
  }
}

export function AccountReturn() {
  const [target, setTarget] = useState<string | null>(null)
  useEffect(() => {
    if (location.origin !== PREVIOUS_SITE_ORIGIN) return
    function readEntry() {
      const hash = location.hash
      const handoff = returnPathFromAccountFragment(hash)
      const pending = consumePendingReturn()
      const path = handoff ?? validatedReturnPath(history.state?.accountReturn) ?? (hash ? null : pending)
      setTarget(path)
      if (handoff || (!hash && path)) {
        history.replaceState({ ...history.state, accountReturn: path }, '', location.pathname + location.search + '#account')
        document.getElementById('account')?.scrollIntoView()
      }
    }
    readEntry()
    window.addEventListener('hashchange', readEntry)
    return () => window.removeEventListener('hashchange', readEntry)
  }, [])

  if (!target) return null
  return (
    <div className="mt-3 rounded-xl border border-line bg-surface px-4 py-2">
      <p className="text-sm text-muted">로그인 상태는 이 주소에서만 유지돼요. 대표 주소로 돌아가면 공개 학습을 이어갈 수 있어요.</p>
      <a href={publicReturnHref(target)} rel="noreferrer" className="inline-flex min-h-11 items-center text-sm font-semibold text-accent underline">
        별타래 대표 주소에서 보던 곳으로 →
      </a>
    </div>
  )
}
