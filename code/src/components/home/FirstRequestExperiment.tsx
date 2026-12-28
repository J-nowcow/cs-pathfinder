'use client'

import { useLayoutEffect, useState } from 'react'
import { cacheState, changeState, homeQuestions, initialState } from '../../../orbit-search/src/model.js'
import { useWorkbenchStar } from './useWorkbenchStar'

export function FirstRequestExperiment({ heading }: { heading: { id: string; text: string } }) {
  const [state, setState] = useState(() => initialState('cache'))
  const star = useWorkbenchStar({ topic: 'cache', question: homeQuestions.cache.id, state }, state.result !== 'idle')

  useLayoutEffect(() => {
    const stored = cacheState(history.state?.homeFirstRequest)
    if (stored) setState(stored)
  }, [])

  function request() {
    if (state.result === 'cache') return
    const next = changeState('cache', state, 'request')
    setState(next)
    history.replaceState({ ...history.state, homeFirstRequest: next }, '')
  }

  return (
    <section className="sk-workbench" aria-labelledby={heading.id}>
      <h2 id={heading.id} tabIndex={-1}>{heading.text}</h2>
      <p className="sk-instruction">페이지를 두 번 열어 어디에서 응답을 받는지 비교해 보세요.</p>
      <div className="sk-visual sk-trace sk-first-request" data-result={state.result}>
        <dl className="sk-diagram">
          <div>
            <img src="/home/studio-server.webp" width={420} height={366} alt="" />
            <dt>서버</dt>
            <dd>요청 {state.requests}회</dd>
          </div>
          <div>
            <img src="/home/studio-laptop.webp" width={500} height={396} alt="" />
            <dt>내 기기</dt>
            <dd>{state.fresh ? '응답 보관 중' : '보관한 응답 없음'}</dd>
          </div>
        </dl>
        <span className="sk-trace-source" aria-hidden="true">{state.result === 'server' ? '서버 → 기기' : state.result === 'cache' ? '기기에서 재사용' : '첫 요청 전'}</span>
      </div>
      <p className="sk-visual-result" role="status" aria-atomic="true">
        {state.result === 'server' ? '서버에서 응답을 받아 기기에 보관했어요.'
          : state.result === 'cache' ? '두 번째는 기기에 저장한 응답을 다시 썼어요. 이렇게 다음에 쓸 응답을 보관하는 곳이 캐시예요.' : ''}
      </p>
      <div className="sk-controls">
        <button className="sk-primary" type="button" onClick={request} aria-disabled={state.result === 'cache'}>
          {state.result === 'idle' ? '페이지 열기' : '같은 페이지 다시 열기'}
        </button>
        {state.result !== 'idle' && star.button}
      </div>
      {star.feedback}
      {state.result === 'cache' && <div className="sk-actions sk-follow-up">
        <a href="/orbit/learn/cache/intro">캐시의 원리 읽기 <span aria-hidden="true">→</span></a>
        <a href="/#diagnose">응답을 언제까지 보관하는지 실험하기 <span aria-hidden="true">→</span></a>
      </div>}
    </section>
  )
}
