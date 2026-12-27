'use client'

import { createContext, useContext, useEffect, useId, useState, type ReactNode } from 'react'
import { questionFor, readSavedStars, savedStarForTopic, storageKey, type Star, type Topic } from '../../../orbit-search/src/model.js'
import { reviewChallenge } from '../../../orbit-search/src/review.js'
import { PreviousRecords } from './PreviousRecords'
import { SavedDbExperiment } from './SavedDbExperiment'
import { savedStarsChanged } from './saved-stars-event'
import './saved-experiments.css'

const StarsContext = createContext<ReturnType<typeof useSavedExperiments> | null>(null)

function useSavedExperiments() {
  const [saved, setSaved] = useState<ReturnType<typeof readSavedStars>>()
  const [showHomeReview, setShowHomeReview] = useState(false)
  const refresh = () => setSaved(readSavedStars(() => localStorage))

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === storageKey || event.key === null) refresh()
    }
    const initial = readSavedStars(() => localStorage)
    setSaved(initial)
    // The first save offers review beside the button. Keep the workbench in place until the next visit.
    setShowHomeReview(initial.entries.some(canReview))
    window.addEventListener('storage', onStorage)
    window.addEventListener('pageshow', refresh)
    window.addEventListener(savedStarsChanged, refresh)
    return () => {
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('pageshow', refresh)
      window.removeEventListener(savedStarsChanged, refresh)
    }
  }, [])

  return { saved, refresh, showHomeReview }
}

export function SavedStarsProvider({ children }: { children: ReactNode }) {
  const records = useSavedExperiments()
  return <StarsContext.Provider value={records}>{children}</StarsContext.Provider>
}

function canReview(star: Star) {
  return star.topic !== 'git' || reviewChallenge(star.topic, star.state) !== null
}

function reviewHref(star: Star) {
  return `/orbit/private#learn/${star.topic}/${star.question}/saved/review`
}

export function SavedTopicExperiment({ topic, className }: { topic: Topic; className?: string }) {
  const { saved } = useSavedExperiments()
  const star = saved && savedStarForTopic(saved.entries, topic)
  if (!star) return null
  return <p className={className}>
    <a href={`/orbit/private#learn/${star.topic}/${star.question}/saved`}>
      별에 담은 조건 열기 · {questionFor(star.topic, star.question)?.text} →
    </a>
  </p>
}

export function HomeStarReview() {
  const records = useContext(StarsContext)
  const recent = records?.showHomeReview ? records.saved?.entries.findLast(canReview) : undefined
  if (!recent) return null
  return (
    <a className="sk-resume-star" href={reviewHref(recent)}>
      <span className="sk-resume-icon" aria-hidden="true">✦</span>
      <span><small>최근에 담은 별</small>{questionFor(recent.topic, recent.question)?.text}</span>
      <strong>복습하기 <span aria-hidden="true">→</span></strong>
    </a>
  )
}

export function SavedExperiments({ progress = false }: { progress?: boolean }) {
  if (progress) return <SavedStarsProvider><SavedRecords progress /></SavedStarsProvider>
  return <SavedRecords progress={false} />
}

function SavedRecords({ progress }: { progress: boolean }) {
  const titleId = useId()
  const records = useContext(StarsContext)
  if (!records) return null
  const { saved, refresh } = records
  const latest = saved?.entries.at(-1)
  const recent = progress ? saved?.entries.findLast(canReview) : undefined
  return (
    <section className="sk-saved" aria-labelledby={titleId}>
      <div className="sk-saved-main">
        <h3 id={titleId}>이 브라우저의 내 별자리</h3>
        {saved?.partial && <p>일부 별을 읽지 못했어요. 읽은 별은 열 수 있어요.</p>}
        {latest ? (
          <>
            {recent && <a className="sk-latest" href={reviewHref(recent)}>
              <span>{questionFor(recent.topic, recent.question)?.text} <strong>복습하기 →</strong></span>
            </a>}
            <a href={`/orbit/private#learn/${latest.topic}/${latest.question}/saved`}>저장한 실험 열기</a>
          </>
        ) : saved?.available === false ? (
          <>
            <p>이 브라우저에 담은 별을 읽지 못했어요. 저장 설정을 확인해 주세요.</p>
            <button onClick={refresh}>다시 읽기</button>
          </>
        ) : saved && (
          <p>아직 담은 별이 없어요. <a href={progress ? '/#experiment' : '#experiment'}>실험에서 조건을 바꿔 첫 별을 담아 보세요.</a></p>
        )}
        <a className="sk-all-stars" href="/orbit/private#stars">{latest ? '다른 별 고르기' : '내 별자리 열기'} →</a>
      </div>
      <SavedDbExperiment className="sk-saved-db" />
      <PreviousRecords />
    </section>
  )
}
