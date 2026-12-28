'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { accountEntryHref } from '@/lib/account-return'
import { PREVIOUS_SITE_ORIGIN, PUBLIC_SITE_ORIGIN } from '@/lib/site'
import './saved-experiments.css'

const subscribe = () => () => {}

export function PreviousRecords() {
  const available = useSyncExternalStore(subscribe, () => location.origin === PUBLIC_SITE_ORIGIN, () => false)
  const disclosure = useRef<HTMLDetailsElement>(null)
  const [requested, setRequested] = useState(false)
  useEffect(() => {
    function reveal() {
      setRequested(location.hash === '#previous-records')
    }
    reveal()
    window.addEventListener('hashchange', reveal)
    return () => window.removeEventListener('hashchange', reveal)
  }, [])
  useEffect(() => {
    if (requested && disclosure.current) {
      disclosure.current.open = true
      disclosure.current.scrollIntoView({ block: 'nearest' })
    }
  }, [available, requested])
  if (!available && !requested) return null
  return (
    <details className="sk-legacy-note" id="previous-records" ref={disclosure}>
      <summary>이전 주소에서 저장한 기록 찾기</summary>
      <p>브라우저 기록은 주소마다 따로 보관돼요. 저장할 때 쓴 브라우저와 주소에서 열 수 있어요.</p>
      {available && <>
      <a href={`${PREVIOUS_SITE_ORIGIN}/orbit/private#stars`} rel="noreferrer">캐시·Git·RAG 별 복습</a>
      <a href={`${PREVIOUS_SITE_ORIGIN}/learn/library`} rel="noreferrer">읽던 자료와 연습 답안</a>
      <a href={`${PREVIOUS_SITE_ORIGIN}/learn/progress`} rel="noreferrer">DB 연결 보충 실험과 복습 기록</a>
      <a href={accountEntryHref(location)}
        onClick={(event) => { event.currentTarget.href = accountEntryHref(location) }} rel="noreferrer">기존 계정과 CS 기록</a>
      </>}
    </details>
  )
}
