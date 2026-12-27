'use client'

import { useEffect, useState } from 'react'
import { DB_RESUME_HREF } from '@/components/study-poc/comparison-bookmark'
import { WORKSPACE_KEY } from '@/lib/study-poc/contract'
import { readWorkspace } from '@/lib/study-poc/storage'

export function SavedDbExperiment({ className }: { className?: string } = {}) {
  const [saved, setSaved] = useState(false)
  useEffect(() => {
    function refresh() {
      try {
        const { status, state } = readWorkspace(window.localStorage)
        setSaved(status === 'ready' && Boolean(state?.currentSessionId))
      } catch {
        setSaved(false)
      }
    }

    function onStorage(event: StorageEvent) {
      if (event.key === WORKSPACE_KEY || event.key === null) refresh()
    }

    refresh()
    window.addEventListener('storage', onStorage)
    window.addEventListener('pageshow', refresh)
    return () => {
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('pageshow', refresh)
    }
  }, [])

  return saved ? <p className={className}><a className="inline-flex min-h-11 items-center underline underline-offset-4" href={DB_RESUME_HREF}>저장한 DB 연결 보충 실험 열기 →</a></p> : null
}
