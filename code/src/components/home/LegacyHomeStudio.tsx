'use client'

import { useCallback, useLayoutEffect, useState, type KeyboardEvent, type ReactNode } from 'react'
import { GitWorkbench, RagWorkbench } from './RelatedExperiments'
import { CacheWorkbench } from './CacheWorkbench'
import { HomeRecords, LatestReviewLink } from './SavedExperiments'

const scenarios = [
  { id: 'cache', title: '앱에 표시되는 업로드 한도', label: '앱이 파일을 계속 거절할 때', Workbench: CacheWorkbench },
  { id: 'git', title: '내가 바꾼 코드', label: '같은 코드를 따로 작업할 때', Workbench: GitWorkbench },
  { id: 'rag', title: 'AI가 참고한 문서', label: '최신 안내와 답변이 다를 때', Workbench: RagWorkbench },
] as const

type Scenario = typeof scenarios[number]['id']

function ScenarioIcon({ id }: { id: Scenario }) {
  return <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor"
    strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {id === 'cache' && <path d="M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5" />}
    {id === 'git' && <><circle cx="6" cy="5" r="2.3" /><circle cx="6" cy="19" r="2.3" /><circle cx="18" cy="8" r="2.3" /><path d="M6 8v8m0 0c1-6 12 0 12-6" /></>}
    {id === 'rag' && <><path d="M11 20H4V3h10l4 4v3M7 8h6" /><circle cx="15.5" cy="15" r="3.3" /><path d="m18 18 3 3" /></>}
  </svg>
}

export function LegacyHomeStudio({ showRecords = false, showHero = false, shelf }: {
  showRecords?: boolean; showHero?: boolean; shelf?: ReactNode
} = {}) {
  const [selected, setSelected] = useState<Scenario>('cache')
  const [guided, setGuided] = useState(false)
  const [guideVisits, setGuideVisits] = useState(0)
  const [tips, setTips] = useState<Partial<Record<Scenario, string>>>({})
  const updateTip = useCallback((topic: Scenario, tip: string) => {
    setTips(previous => previous[topic] === tip ? previous : { ...previous, [topic]: tip })
  }, [])

  useLayoutEffect(() => {
    function restoreScenario() {
      const saved = history.state?.homeScenario
      if (saved === 'cache' || saved === 'git' || saved === 'rag') setSelected(saved)
    }
    function openWorkbench() {
      if (location.hash === '#diagnose') {
        chooseScenario('cache')
        setGuided(true)
        setGuideVisits(visits => visits + 1)
      } else if (location.hash === '#experiment') chooseScenario('cache')
    }
    restoreScenario()
    if (location.hash === '#diagnose') openWorkbench()
    window.addEventListener('popstate', restoreScenario)
    window.addEventListener('hashchange', openWorkbench)
    return () => {
      window.removeEventListener('popstate', restoreScenario)
      window.removeEventListener('hashchange', openWorkbench)
    }
  }, [])

  useLayoutEffect(() => {
    if (guideVisits === 0) return
    const guide = document.getElementById('diagnose')
    guide?.focus({ preventScroll: true })
    guide?.scrollIntoView({ block: 'start' })
  }, [guideVisits])

  function chooseScenario(id: Scenario) {
    setSelected(id)
    history.replaceState({ ...history.state, homeScenario: id }, '')
  }

  function selectFromKeyboard(event: KeyboardEvent, index: number) {
    const last = scenarios.length - 1
    const next = event.key === 'ArrowDown' ? (index + 1) % scenarios.length
      : event.key === 'ArrowUp' ? (index + last) % scenarios.length
      : event.key === 'Home' ? 0 : event.key === 'End' ? last : -1
    if (next === -1) return
    event.preventDefault()
    const id = scenarios[next].id
    chooseScenario(id)
    document.getElementById(`sk-tab-${id}`)?.focus()
  }

  return (
    <>
    {showHero && <section className="sk-hero" aria-labelledby="sk-title">
      <img src="/orbit/assets/hero.webp" width={2172} height={724} alt="" fetchPriority="high" />
      <div className="sk-hero-copy">
        <h1 id="sk-title">개발하다 만난 문제,<br />다음엔 스스로 풀 수 있게</h1>
        <p>별타래는 개발 원리를 직접 실험하며 배우는 곳이에요.<br />첫 실습에서는 서버 설정을 바꿔도 앱에 이전 한도가 남는 이유를 찾아봐요.</p>
        <div className="sk-hero-actions">
          <a className="sk-hero-start" href="#diagnose" onClick={event => {
            if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
            event.preventDefault()
            chooseScenario('cache')
            setGuided(true)
            setGuideVisits(visits => visits + 1)
          }}>업로드 한도 실험하기 <span aria-hidden="true">↓</span></a>
          <LatestReviewLink />
        </div>
      </div>
    </section>}
    <section className="sk-studio" id="experiment" tabIndex={-1} aria-labelledby="sk-switch-title">
      <aside className="sk-scenarios" id="questions" tabIndex={-1} aria-labelledby="sk-switch-title">
        <h2 id="sk-switch-title">실험 주제</h2>
        <div role="tablist" aria-labelledby="sk-switch-title" aria-orientation="vertical">
          {scenarios.map((scenario, index) => (
            <button key={scenario.id} type="button" role="tab" id={`sk-tab-${scenario.id}`}
              aria-controls={`sk-panel-${scenario.id}`} aria-selected={selected === scenario.id}
              tabIndex={selected === scenario.id ? 0 : -1} onClick={() => chooseScenario(scenario.id)}
              onKeyDown={(event) => selectFromKeyboard(event, index)}>
              <ScenarioIcon id={scenario.id} />
              <span><strong>{scenario.title}</strong><small>{scenario.label}</small></span>
            </button>
          ))}
        </div>
        <noscript>
          <a href="/orbit/learn/git/main">Git 실험 열기</a>
          <a href="/orbit/learn/rag/update">AI 자료 실험 열기</a>
        </noscript>
      </aside>
      <div className="sk-panels">
        {scenarios.map(({ id, Workbench }) => (
          <div key={id} id={`sk-panel-${id}`} role="tabpanel" aria-labelledby={`sk-tab-${id}`} hidden={selected !== id}>
            {id === 'cache' ? <CacheWorkbench onTip={updateTip} guided={guided} controlsFirst={showHero} /> : <Workbench onTip={updateTip} />}
          </div>
        ))}
        {shelf}
      </div>
      <div className="sk-secondary">
        <a className="sk-all-questions" href="/orbit">실험실의 모든 질문 <span aria-hidden="true">→</span></a>
        {showRecords && <section className="sk-records" id="my-learning" tabIndex={-1} aria-label="실험 기록">
          <HomeRecords tip={tips[selected]} />
        </section>}
      </div>
    </section>
    </>
  )
}
