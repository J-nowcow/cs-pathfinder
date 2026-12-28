'use client'

import { useEffect, useState } from 'react'
import { InvalidStarsError, readSavedStars, saveStar, storageKey, type Star } from '../../../orbit-search/src/model.js'
import { savedStarsChanged } from './saved-stars-event'

export function useWorkbenchStar(star: Star, canSave: boolean) {
  const { topic, question, state } = star
  const path = `/orbit/private#learn/${topic}/${question}/saved`
  const snapshot = JSON.stringify(state)
  const [result, setResult] = useState<{ snapshot: string; saved: boolean; message: string } | null>(null)
  const feedback = result?.snapshot === snapshot ? result : null

  useEffect(() => {
    if (!feedback?.saved) return
    function refresh() {
      const stored = readSavedStars(() => localStorage).entries.find(entry =>
        entry.topic === topic && entry.question === question,
      )
      if (JSON.stringify(stored?.state) !== snapshot) {
        setResult({ snapshot, saved: false, message: '다른 탭에서 저장한 별이 바뀌었어요.' })
      }
    }
    function fromStorage(event: StorageEvent) {
      if (event.key === storageKey || event.key === null) refresh()
    }
    window.addEventListener('storage', fromStorage)
    window.addEventListener('pageshow', refresh)
    return () => {
      window.removeEventListener('storage', fromStorage)
      window.removeEventListener('pageshow', refresh)
    }
  }, [feedback?.saved, topic, question, snapshot])

  function save() {
    if (!canSave) return
    try {
      const changed = star.topic === 'git' ? saveStar(localStorage, 'git', question, star.state)
        : star.topic === 'rag' ? saveStar(localStorage, 'rag', question, star.state)
        : saveStar(localStorage, 'cache', question, star.state)
      if (changed) window.dispatchEvent(new Event(savedStarsChanged))
      setResult({ snapshot, saved: true,
        message: changed ? '이 브라우저의 내 별자리에 담았어요.' : '같은 조건이 이미 내 별자리에 있어요.' })
    } catch (error) {
      setResult({ snapshot, saved: false, message: error instanceof InvalidStarsError
        ? '기존 별을 읽을 수 없어 새 조건을 담지 못했어요. 기존 기록은 그대로 있어요.'
        : '저장하지 못했어요. 브라우저의 저장 설정을 확인하고 다시 눌러 주세요.' })
    }
  }

  return {
    clear: () => setResult(null),
    button: <button className="sk-save" type="button" onClick={save} disabled={!canSave}>
      <span aria-hidden="true">☆</span> 내 별자리에 저장
    </button>,
    feedback: <p className="sk-feedback" role="status">
      {feedback?.message}{feedback?.saved && <>
        {' '}<a href={path}>저장한 조건 열기</a>
        <a href={path + '/review'}>이 조건으로 복습하기</a>
      </>}
    </p>,
  }
}
