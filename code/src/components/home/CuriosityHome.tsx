'use client'

import { useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { HomeQuestionForm } from './HomeQuestionForm'
import { CacheWorkbench } from './CacheWorkbench'
import { FirstRequestExperiment } from './FirstRequestExperiment'
import { GitWorkbench, RagWorkbench } from './RelatedExperiments'
import { HomeRecords } from './SavedExperiments'
import { GrowthBanner, GrowthHome, useGrowthStar, type GrowthPractice } from './GrowthHome'
import { lessonForQuestion } from './growth-lessons'
import { QuestionPreview } from './QuestionPreview'
import { SqlPracticeDialog } from './sql/SqlPractice'
import { homeQuestions } from '../../../orbit-search/src/model.js'

const questions = [
  { id: 'rag', title: homeQuestions.rag.text, preview: '안내 문서를 고쳐 예시 답변을 비교해요.' },
  { id: 'cache', title: homeQuestions.cache.text, preview: '첫 요청과 다음 요청이 가는 길을 살펴봐요.' },
  { id: 'git', title: homeQuestions.git.text, preview: '내 작업을 기록하고 두 갈래를 비교해요.' },
] as const

export type HomeQuestion = typeof questions[number]['id']
type View = HomeQuestion | 'experiment' | 'diagnose' | null

function experimentAt(hash: string): View {
  if (hash === '#experiment') return 'experiment'
  if (hash === '#diagnose') return 'diagnose'
  return questions.find(({ id }) => hash === `#experiment-${id}`)?.id ?? null
}

export function CuriosityHome({ shelf }: { shelf?: ReactNode }) {
  const saved = useGrowthStar()
  const recent = saved.kind === 'ready' ? saved.star : undefined
  const recentLesson = recent ? lessonForQuestion(recent.question) : undefined
  const progress = recent?.exercise
  const continuation = recentLesson && progress?.version === 1 && progress.lesson === recentLesson
    && (progress.level === 2 || progress.level === 3) ? { lesson: recentLesson, level: progress.level } : undefined
  const practice = useRef<GrowthPractice>(null)
  const [view, setView] = useState<View>(null)
  const [visited, setVisited] = useState<Exclude<View, null>[]>([])
  const [focus, setFocus] = useState<{ id: string } | null>(null)
  const lastChoice = useRef<HomeQuestion | null>(null)

  useLayoutEffect(() => {
    function restore() {
      const hash = location.hash
      const next = experimentAt(hash)
      show(next)
      if (next) {
        if (next !== 'experiment' && next !== 'diagnose') lastChoice.current = next
        setFocus({ id: next === 'diagnose' ? 'diagnose' : `sk-heading-${next}` })
      } else if (hash === '#questions' && lastChoice.current) setFocus({ id: `sk-choice-${lastChoice.current}` })
      else if (hash === '#growth' || hash.startsWith('#growth/')) setFocus({ id: 'growth' })
      else if (hash === '#questions' || hash === '#my-learning' || hash === '#desk-shelf-title' || hash === '#ask-a-question') {
        setFocus({ id: hash.slice(1) })
      }
    }
    restore()
    window.addEventListener('hashchange', restore)
    return () => window.removeEventListener('hashchange', restore)
  }, [])

  useLayoutEffect(() => {
    if (!focus) return
    const target = document.getElementById(focus.id)
    if (focus.id === 'ask-a-question' && target instanceof HTMLTextAreaElement && target.disabled) {
      // The hash can be present on the server-rendered page before the form is interactive.
      const frame = requestAnimationFrame(() => target.focus({ preventScroll: true }))
      return () => cancelAnimationFrame(frame)
    }
    target?.focus({ preventScroll: true })
    if (focus.id.startsWith('sk-heading')) window.scrollTo({ top: 0 })
    else target?.scrollIntoView({ block: focus.id.startsWith('sk-choice') ? 'nearest' : 'start' })
  }, [focus])

  function show(next: View) {
    setView(next)
    if (next) setVisited(previous => previous.includes(next) ? previous : [...previous, next])
  }

  function navigate(event: MouseEvent<HTMLAnchorElement>, next: HomeQuestion | null) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    const hash = next ? `#experiment-${next}` : '#questions'
    history.pushState({ ...history.state }, '', hash)
    show(next)
    if (next) lastChoice.current = next
    setFocus({ id: next ? `sk-heading-${next}` : lastChoice.current ? `sk-choice-${lastChoice.current}` : 'questions' })
  }

  return <div className="sk-curiosity">
    <div hidden={view !== null}>
      <HomeQuestionForm practiceQuestion={recentLesson ? recent?.question : undefined}
        openPractice={(lesson, trigger) => practice.current?.open(lesson, trigger)}
        banner={form => <GrowthBanner resume={continuation}>{form}</GrowthBanner>} />
      <div className="sk-sql-entry">
        <div>
          <h2>데이터베이스 실습</h2>
          <p>조인, 집계, 커밋의 결과를 예상하고 SQLite에서 확인해요.</p>
        </div>
        <div className="sk-sql-entry-actions">
          <SqlPracticeDialog />
          <SqlPracticeDialog initial="direct" label="SQL 직접 쓰기" />
        </div>
      </div>
      <GrowthHome saved={saved} practiceRef={practice} />
      <section className="sk-choices" id="questions" tabIndex={-1} aria-labelledby="sk-switch-title">
        <div className="sk-choices-heading">
          <h2 id="sk-switch-title">별타래 실험 더 보기</h2>
          <a href="/orbit#topics">모든 주제 보기 <span aria-hidden="true">→</span></a>
        </div>
        <ul className="sk-choices-list">
          {questions.map(({ id, title, preview }) => (
            <li key={id}>
              <a className="sk-choice" id={`sk-choice-${id}`} href={`#experiment-${id}`} onClick={event => navigate(event, id)} aria-labelledby={`sk-question-${id} sk-action-${id}`} aria-describedby={`sk-preview-${id}`}>
                <QuestionPreview topic={id} />
                <h3 id={`sk-question-${id}`}>{title}</h3>
                <span className="sk-choice-description" id={`sk-preview-${id}`}>{preview}</span>
                <span className="sk-choice-action" id={`sk-action-${id}`}>실험하기 <span aria-hidden="true">→</span></span>
              </a>
            </li>
          ))}
        </ul>
        <noscript>
          <a href="/orbit/learn/rag/update">문서로 답하는 AI 실험</a>{' · '}
          <a href="/orbit/learn/cache/intro">같은 요청을 두 번 보내는 실험</a>{' · '}
          <a href="/orbit/learn/git/main">팀과 따로 작업하는 실험</a>
        </noscript>
      </section>
    </div>

    {questions.filter(({ id }) => visited.includes(id)).map(({ id, title }) => {
      const heading = { id: `sk-heading-${id}`, text: title }
      return <div key={id} className="sk-visit" hidden={view !== id}>
        <a className="sk-back" href="#questions" onClick={event => navigate(event, null)}><span aria-hidden="true">←</span> 다른 질문 고르기</a>
        {id === 'rag' ? <RagWorkbench heading={heading} />
          : id === 'git' ? <GitWorkbench heading={heading} /> : <FirstRequestExperiment heading={heading} />}
      </div>
    })}
    {(visited.includes('experiment') || visited.includes('diagnose')) && (
      <div className="sk-visit" id="experiment" hidden={view !== 'experiment' && view !== 'diagnose'}>
        <a className="sk-back" href="#questions" onClick={event => navigate(event, null)}><span aria-hidden="true">←</span> 다른 질문 고르기</a>
        <CacheWorkbench onTip={ignoreTip} guided={view === 'diagnose'} controlsFirst headingId="sk-heading-experiment" />
      </div>
    )}

    <div id="my-learning" tabIndex={-1} hidden={view !== null}>
      <section className="sk-records" aria-label="실험 기록"><HomeRecords compact /></section>
      {shelf}
    </div>
  </div>
}

const ignoreTip = () => {}
