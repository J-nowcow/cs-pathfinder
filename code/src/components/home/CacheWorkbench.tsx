'use client'

import { useLayoutEffect, useRef, useState } from 'react'
import { useWorkbenchStar } from './useWorkbenchStar'
import {
  changeState,
  initialState,
  cacheState,
  cacheExpiryPath,
  cacheExplanationHref,
  type CacheState,
} from '../../../orbit-search/src/model.js'

const details = cacheExpiryPath
const cacheQuestion = 'expiry'
const displayValue = (value: CacheState['stored']) =>
  value === 'before' ? '10 MB' : value === 'after' ? '50 MB' : '아직 없음'

function cacheTip(state: CacheState, adjustment: 'edit' | 'expire' | null) {
  if (state.result === 'idle') return '요청을 보내 보세요. 서버가 준 한도가 앱에 나타나요.'
  if (adjustment === 'expire') return '다시 요청해 보세요. 이번에는 어디에서 응답이 올까요?'
  if (state.origin === 'before') return '50 MB로 바꿔 보세요. 앱에 표시된 한도도 바뀔까요?'
  if (adjustment === 'edit') return '다시 요청해 보세요. 앱에는 어느 값이 나타날까요?'
  if (state.stored === 'before') return '보관 기한을 끝내고 다시 요청해 보세요.'
  return '두 값이 같아졌어요. 언제 서버 요청이 늘었는지 떠올려 보세요.'
}

export function CacheWorkbench({ onTip, guided = false, controlsFirst = false, headingId = 'sk-workbench-title' }: {
  onTip: (topic: 'cache', tip: string) => void; guided?: boolean; controlsFirst?: boolean; headingId?: string
}) {
  const [state, setState] = useState(() => initialState('cache'))
  const current = useRef(state)
  const requestButton = useRef<HTMLButtonElement>(null)
  const [prediction, setPrediction] = useState<'stored' | 'server' | null>(null)
  const [adjustment, setAdjustment] = useState<'edit' | 'expire' | null>(null)
  const star = useWorkbenchStar({ topic: 'cache', question: cacheQuestion, state }, state.result !== 'idle')

  function move(action: 'edit' | 'expire' | 'request') {
    const before = current.current
    if (action === 'edit' && (before.result === 'idle' || before.origin === 'after')) return
    if (action === 'expire' && !before.fresh) return
    const next = changeState('cache', before, action)
    updateCondition(next, action === 'request' ? null : action)
    star.clear()
  }

  function updateCondition(next: CacheState, nextAdjustment: typeof adjustment = null) {
    current.current = next
    setState(next)
    setAdjustment(nextAdjustment)
    history.replaceState({ ...history.state, homeCacheState: next, homeCacheAdjustment: nextAdjustment }, '')
  }

  useLayoutEffect(() => {
    const button = requestButton.current
    if (!button) return
    button.dataset.homeRequestReady = 'true'
    const restored = cacheState(history.state?.homeCacheState)
    if (restored) {
      current.current = restored
      setState(restored)
      const pending = history.state.homeCacheAdjustment
      if (pending === 'edit' || pending === 'expire') setAdjustment(pending)
    }
    if (button.dataset.pendingRequest) {
      delete button.dataset.pendingRequest
      button.removeAttribute('aria-busy')
      move('request')
    }
    return () => { delete button.dataset.homeRequestReady }
  }, [])

  const tip = cacheTip(state, adjustment)
  useLayoutEffect(() => { onTip('cache', tip) }, [onTip, tip])

  const responseRoute = adjustment === 'edit' ? '아직 다시 요청하지 않았어요.'
    : adjustment === 'expire' ? '응답 보관 기한이 끝났어요.'
    : state.result === 'idle' ? '아직 요청하지 않았어요.'
    : state.result === 'cache' ? '기기에 보관한 응답을 썼어요.'
    : '서버에서 응답을 받았어요.'
  const nextStep = state.result === 'idle' ? '서버에서 응답이 오면 앱이 한동안 보관해요.'
    : adjustment === 'expire' ? '이제 다시 요청해 보세요.'
    : state.origin === 'before' ? '한도를 올리고 다시 요청해 보세요.'
    : state.stored === 'before' && state.result !== 'cache' ? '다시 요청해서 어느 값이 오는지 보세요.'
    : state.stored === 'before' && state.fresh ? '보관 기한을 끝내면 어디에서 응답이 올까요?'
    : state.stored === 'before' ? '이제 다시 요청해 보세요.'
    : '바뀐 조건을 별에 담아 둘 수 있어요.'

  const inlineResult = controlsFirst && !guided
  const guide = (
    <div className="sk-guide" id="diagnose" tabIndex={-1} aria-labelledby="sk-guide-title">
      <h3 id="sk-guide-title">앱은 어느 값을 읽을까요?</h3>
      {state.result === 'idle' && <p>먼저 요청을 보내 앱이 처음 받은 한도를 확인해 보세요.</p>}
      {state.result !== 'idle' && state.origin === 'before' && adjustment !== 'expire' && <p>서버 한도를 50 MB로 바꿔 보세요. 앱의 값까지 바뀌었나요?</p>}
      {adjustment === 'edit' && <fieldset className="sk-prediction">
        <legend>다시 요청하면 앱이 어느 값을 쓸지 예상해 보세요.</legend>
        <label><input type="radio" name="cache-prediction" checked={prediction === 'stored'} onChange={() => setPrediction('stored')} /> 보관했던 10 MB</label>
        <label><input type="radio" name="cache-prediction" checked={prediction === 'server'} onChange={() => setPrediction('server')} /> 서버의 새 한도 50 MB</label>
      </fieldset>}
      {adjustment === 'expire' && <p>다시 요청해서 어디에서 응답이 오는지 확인해 보세요.</p>}
      {state.origin === 'after' && adjustment === null && state.result === 'cache' && state.stored === 'before' &&
        <p>{prediction === 'stored' ? '예상대로 ' : ''}보관 기한이 남아 앱이 10 MB를 다시 썼어요. 기한을 끝내면 어디에서 응답이 올까요?</p>}
      {state.origin === 'after' && state.stored === 'after' && adjustment === null && <p>앱이 새 한도 50 MB를 받았어요. 다음에 두 값이 다르면 앱이 보관한 응답을 쓰는지부터 확인해 보세요.</p>}
    </div>
  )

  const visual = (
    <div className="sk-trace sk-visual" data-result={adjustment ?? state.result}>
      <svg className="sk-constellation" aria-hidden="true" viewBox="0 0 900 330" preserveAspectRatio="none">
        <path d="m38 99 28-38 35 3 34-28m650 264 49-20 24-43" />
        <circle cx="38" cy="99" r="2"/><circle cx="66" cy="61" r="2"/><circle cx="101" cy="64" r="2"/>
        <circle cx="135" cy="36" r="2"/><circle cx="785" cy="300" r="2"/><circle cx="834" cy="280" r="2"/>
        <circle cx="858" cy="237" r="2"/>
      </svg>
      <dl className="sk-diagram sk-readouts">
        <div>
          <img src="/home/studio-server.webp" width={420} height={366} alt="" />
          <dt>서버가 정한 한도</dt>
          <dd>{displayValue(state.origin)}</dd>
        </div>
        <div>
          <img src="/home/studio-laptop.webp" width={500} height={396} alt="" />
          <dt>앱에 표시된 한도</dt>
          <dd>{displayValue(state.stored)}</dd>
        </div>
      </dl>
      <span className="sk-trace-source" aria-hidden="true">{adjustment ? '다음 요청 전'
        : state.result === 'server' ? '서버 → 앱' : state.result === 'cache' ? '앱 안에서 다시 사용' : '요청 전'}</span>
    </div>
  )
  const controls = (
    <div className="sk-controls">
      <button className="sk-request sk-primary" type="button" data-home-request ref={requestButton} suppressHydrationWarning onClick={() => move('request')}><span className="sk-launch-mark" aria-hidden="true" />요청 보내기</button>
      <button type="button" onClick={() => move('edit')} aria-disabled={state.result === 'idle' || state.origin === 'after'}>50 MB로 바꾸기</button>
      <button type="button" onClick={() => move('expire')} aria-disabled={!state.fresh}>보관 기한 끝내기</button>
      {star.button}
    </div>
  )
  const bottom = (
    <div className="sk-bottom">
      <div className="sk-output" role="status" aria-atomic="true">
        <p className="sk-request-route">{responseRoute}</p>
        <p className="sk-next">{nextStep} <span className="sk-count">서버 요청 {state.requests}회</span></p>
        {inlineResult ? <p className="sk-current-readouts">
          <span>서버 <strong>{displayValue(state.origin)}</strong></span>
          <span>앱 <strong>{displayValue(state.stored)}</strong></span>
        </p> : <p className="sr-only">서버 한도 {displayValue(state.origin)}. 앱에 표시된 한도 {displayValue(state.stored)}.</p>}
      </div>
      <div className="sk-actions">
        <button className="sk-reset" disabled={state.result === 'idle'} onClick={() => {
          updateCondition(initialState('cache'))
          setPrediction(null)
          star.clear()
        }}>초기화</button>
        <a href={details} onClick={(event) => {
          if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
          const href = cacheExplanationHref(current.current)
          if (href === details) return
          event.preventDefault()
          location.assign(href)
        }}>원리 읽기 <span aria-hidden="true">↗</span></a>
      </div>
    </div>
  )

  return (
    <section className="sk-workbench" aria-labelledby={headingId}>
      <h2 id={headingId} tabIndex={-1}>업로드 한도를 올렸는데 왜 그대로일까?</h2>
      <fieldset className="sk-cache-panel" data-guided={guided || undefined} data-controls-first={controlsFirst || undefined} data-inline-result={inlineResult || undefined}>
        <legend className="sr-only">실험 조작</legend>
        {guided && guide}
        {!controlsFirst && !guided && visual}
        {controls}
        {inlineResult && bottom}
        {inlineResult && state.origin === 'after' && guide}
        {(controlsFirst || guided) && visual}
        {!inlineResult && bottom}
      </fieldset>
      {star.feedback}
      <noscript><p>이 실험을 하려면 JavaScript를 켜 주세요. <a href={details}>캐시의 원리 읽기</a></p></noscript>
    </section>
  )
}
