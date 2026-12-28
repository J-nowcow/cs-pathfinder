'use client'

import { createContext, useContext, useEffect, useId, useState, type ReactNode } from 'react'
import { gitPointers, homeQuestions, savedQuestionFor, searchProject, readSavedStars, savedStarForTopic, storageKey, type Star, type Topic } from '../../../orbit-search/src/model.js'
import { reviewChallenge } from '../../../orbit-search/src/review.js'
import { PreviousRecords } from './PreviousRecords'
import { SavedDbExperiment } from './SavedDbExperiment'
import { hasQuestionStars, latestQuestionStarHref, questionStarsHref, watchQuestionStars } from './question-stars'
import { savedStarsChanged } from './saved-stars-event'
import './saved-experiments.css'

const StarsContext = createContext<(ReturnType<typeof useSavedExperiments> & { hasQuestions: boolean }) | null>(null)

function useSavedExperiments() {
  const [saved, setSaved] = useState<ReturnType<typeof readSavedStars>>()
  const refresh = () => setSaved(readSavedStars(() => localStorage))

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === storageKey || event.key === null) refresh()
    }
    refresh()
    window.addEventListener('storage', onStorage)
    window.addEventListener('pageshow', refresh)
    window.addEventListener(savedStarsChanged, refresh)
    return () => {
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('pageshow', refresh)
      window.removeEventListener(savedStarsChanged, refresh)
    }
  }, [])

  return { saved, refresh }
}

export function SavedStarsProvider({ children, showQuestionStars = false }: { children: ReactNode; showQuestionStars?: boolean }) {
  const records = useSavedExperiments()
  const [hasQuestions, setHasQuestions] = useState(false)
  useEffect(() => {
    if (!showQuestionStars || !matchMedia('(min-width: 801px)').matches) return
    let active = true
    let refreshNumber = 0
    const refresh = async () => {
      const number = ++refreshNumber
      try {
        const present = await hasQuestionStars()
        if (active && number === refreshNumber) setHasQuestions(present)
      } catch {
        if (active && number === refreshNumber) setHasQuestions(false)
      }
    }
    const stopWatching = watchQuestionStars(refresh)
    void refresh()
    return () => { active = false; stopWatching() }
  }, [showQuestionStars])
  return <StarsContext.Provider value={{ ...records, hasQuestions }}>{children}</StarsContext.Provider>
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
      별에 담은 조건 열기 · {savedQuestionFor(star.topic, star.question)?.text} →
    </a>
  </p>
}

function starCondition(star: Star) {
  if (star.topic === 'git') {
    const { main, feature } = gitPointers(star.state)
    return `main ${main} · feature ${feature}`
  }
  if (star.topic === 'rag') return `검색 자료 · ${searchProject(star.state.indexed).command}`
  if (star.question === homeQuestions.cache.id) {
    const where = { idle: '요청 전', cache: '기기에 보관한 응답', server: '서버 응답' }[star.state.result]
    return `${where} · 서버 요청 ${star.state.requests}회`
  }
  const { origin, stored } = star.state
  const size = (value: typeof stored) => value === 'before' ? '10 MB' : value === 'after' ? '50 MB' : '응답 없음'
  return `서버 ${size(origin)} · 앱 ${size(stored)}`
}

export function LatestReviewLink({ includeUnreviewable = false }: { includeUnreviewable?: boolean } = {}) {
  const records = useContext(StarsContext)
  const recent = records?.saved?.entries.findLast(canReview)
  const last = includeUnreviewable && records?.saved?.entries.at(-1)
  if (!recent && last) return <a className="sk-hero-review" href={`/orbit/private#learn/${last.topic}/${last.question}/saved`}>
    {savedQuestionFor(last.topic, last.question)?.text} · 이어서 하기
  </a>
  if (!recent) return records?.hasQuestions ? <a className="sk-hero-review" href={latestQuestionStarHref}>
    <span className="sk-hero-review-mark" aria-hidden="true">✦</span>최근 별 복습하기
  </a> : null
  const home = homeQuestions[recent.topic]
  const label = recent.question === home.id ? home.label : savedQuestionFor(recent.topic, recent.question)?.text
  return <a className="sk-hero-review" href={reviewHref(recent)}><span className="sk-hero-review-mark" aria-hidden="true">✦</span>최근 별 복습하기 · {label}</a>
}

export function HomeRecords({ tip, compact = false }: { tip?: string; compact?: boolean }) {
  const records = useContext(StarsContext)
  const saved = records?.saved
  const latest = saved?.entries.findLast(canReview) ?? saved?.entries.at(-1)
  return (
    <>
      {latest ? (
        <>
          <h2>실험 이어서 하기</h2>
          <div className="sk-record-line">
            <span className="sk-record-mark" aria-hidden="true">✦</span>
            <div>
              <a href={`/orbit/private#learn/${latest.topic}/${latest.question}/saved`}>{savedQuestionFor(latest.topic, latest.question)?.text}</a>
              <small>{starCondition(latest)}</small>
            </div>
            {canReview(latest) && <a className="sk-record-review" href={reviewHref(latest)}>복습하기</a>}
          </div>
        </>
      ) : saved?.available === false ? (
        <div className="sk-record-empty">
          <p>이 브라우저에 담은 별을 읽지 못했어요.</p>
          <button type="button" onClick={() => records?.refresh()}>다시 읽기</button>
        </div>
      ) : saved && tip && <div className="sk-record-empty sk-record-first">
        <img src="/orbit/assets/loop-focus.webp" width={720} height={480} alt="" />
        <p>{tip}</p>
      </div>}
      {saved?.partial && <p className="sk-record-empty">일부 별을 읽지 못했어요. 읽은 별은 열 수 있어요.</p>}
      <SavedDbExperiment className="sk-studio-db" />
      {records?.hasQuestions && <a className="sk-question-star-home-link" href={questionStarsHref}>내 별자리의 문답 보기 <span aria-hidden="true">→</span></a>}
      {!compact && <nav className="sk-record-links" aria-label="기록 더 보기">
        <a href="/orbit/private#stars">내 별자리</a>
        <a className="sk-narrow-record-link" href="/learn/library">내 서재</a>
        <a className="sk-narrow-record-link" href="/learn/progress">복습·기록</a>
        <a className="sk-narrow-record-link" href="/me">CS 학습 기록</a>
      </nav>}
    </>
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
        <h3 id={titleId}>{progress ? '실험 별' : '이 브라우저의 내 별자리'}</h3>
        {saved?.partial && <p>일부 별을 읽지 못했어요. 읽은 별은 열 수 있어요.</p>}
        {latest ? (
          <>
            {recent && <a className="sk-latest" href={reviewHref(recent)}>
              <span>{savedQuestionFor(recent.topic, recent.question)?.text} <strong>복습하기 →</strong></span>
            </a>}
            <a href={`/orbit/private#learn/${latest.topic}/${latest.question}/saved`}>저장한 실험 열기</a>
          </>
        ) : saved?.available === false ? (
          <>
            <p>이 브라우저에 담은 별을 읽지 못했어요. 저장 설정을 확인해 주세요.</p>
            <button onClick={refresh}>다시 읽기</button>
          </>
       ) : saved && (
          <p>{progress ? '아직 담은 실험이 없어요.' : '아직 담은 별이 없어요.'} <a href={progress ? '/#experiment' : '#experiment'}>실험에서 조건을 바꿔 첫 별을 담아 보세요.</a></p>
        )}
        <a className="sk-all-stars" href="/orbit/private#stars">{latest ? '다른 별 고르기' : '내 별자리 열기'} →</a>
      </div>
      <SavedDbExperiment className="sk-saved-db" />
      <PreviousRecords />
    </section>
  )
}
