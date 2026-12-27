'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { savedStarsChanged } from './saved-stars-event'
import {
  changeState,
  initialState,
  InvalidStarsError,
  readSavedStars,
  storageKey,
  saveStar,
  cacheState,
  cacheExpiryPath,
  cacheExplanationHref,
  type CacheState,
} from '../../../orbit-search/src/model.js'

const details = cacheExpiryPath
const cacheQuestion = 'expiry'
const displayValue = (value: CacheState['stored']) =>
  value === 'before' ? '10 MB' : value === 'after' ? '50 MB' : '아직 없음'

export function CacheWorkbench() {
  const [state, setState] = useState(() => initialState('cache'))
  const current = useRef(state)
  const requestButton = useRef<HTMLButtonElement>(null)
  const [saveMessage, setSaveMessage] = useState('')
  const [face, setFace] = useState<'focus' | 'discovery' | 'success'>('focus')

  useEffect(() => {
    if (face !== 'success') return
    function refresh() {
      const entry = readSavedStars(() => localStorage).entries.find(star =>
        star.topic === 'cache' && star.question === cacheQuestion,
      )
      if (JSON.stringify(entry?.state) !== JSON.stringify(state)) {
        setFace('focus')
        setSaveMessage('다른 탭에서 저장한 별이 바뀌었어요.')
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
  }, [face, state])

  function move(action: 'edit' | 'expire' | 'request') {
    const before = current.current
    const next = changeState('cache', before, action)
    const revealed = next.stored !== next.origin || next.stored !== before.stored
    updateCondition(next)
    setFace(action === 'request' && revealed ? 'discovery' : 'focus')
    setSaveMessage('')
  }

  function updateCondition(next: CacheState) {
    current.current = next
    setState(next)
    history.replaceState({ ...history.state, homeCacheState: next }, '')
  }

  useLayoutEffect(() => {
    const button = requestButton.current
    if (!button) return
    button.dataset.homeRequestReady = 'true'
    const restored = cacheState(history.state?.homeCacheState)
    if (restored) {
      current.current = restored
      setState(restored)
    }
    if (button.dataset.pendingRequest) {
      delete button.dataset.pendingRequest
      button.removeAttribute('aria-busy')
      move('request')
    }
    return () => { delete button.dataset.homeRequestReady }
  }, [])

  const save = () => {
    try {
      const changed = saveStar(localStorage, 'cache', cacheQuestion, state)
      if (changed) window.dispatchEvent(new Event(savedStarsChanged))
      setFace('success')
      setSaveMessage(changed ? '이 브라우저의 내 별자리에 담았어요.' : '같은 조건이 이미 내 별자리에 있어요.')
    } catch (error) {
      setFace('focus')
      setSaveMessage(error instanceof InvalidStarsError
        ? '기존 별을 읽을 수 없어 새 조건을 담지 못했어요. 기존 기록은 그대로 있어요.'
        : '저장하지 못했어요. 브라우저의 저장 설정을 확인하고 다시 눌러 주세요.')
    }
  }

  const nextStep = state.result === 'idle'
    ? '첫 요청을 보내 보세요.'
    : state.origin === 'before'
      ? '서버 설정을 50 MB로 바꾸고 다시 요청해 보세요.'
      : state.stored === 'before' && state.result !== 'cache'
        ? '다시 요청해서 어느 값이 돌아오는지 살펴보세요.'
        : state.stored === 'before' && state.fresh
          ? '보관 기한을 끝낸 뒤 다시 요청해 보세요.'
          : state.stored === 'before'
            ? '이제 다시 요청해 보세요.'
            : '50 MB를 받았어요. 바뀐 조건을 저장해 둘 수 있어요.'
  const responseReason = state.result === 'idle'
    ? '아직 요청을 보내지 않았어요.'
    : state.result === 'cache'
      ? '앱이 기기에 보관한 응답(캐시)을 다시 썼어요.'
      : '서버에서 설정값을 읽어 응답을 보관했어요.'

  return (
    <div className="sk-stage">
      <div className="sk-story">
        <p className="sk-tag">개발하다 생긴 궁금증을 작은 실험으로</p>
        <h1 id="sk-title">업로드 한도를 올렸는데 왜 그대로일까?</h1>
        <p className="sk-dek">먼저 앱이 사용할 업로드 한도를 요청해 보세요. 서버 값을 올린 뒤 같은 요청을 다시 보내면 앱에 언제 반영되는지 볼 수 있어요.</p>
        <a className="sk-find" href="/orbit#search">다른 질문이나 수업 찾기 →</a>
        <div className="sk-companion" aria-hidden="true">
          <img src={`/orbit/assets/loop-${face}.webp`} width="720" height="480" alt="" />
        </div>
      </div>
      <section className="sk-workbench" id="experiment" aria-labelledby="sk-workbench-title" tabIndex={-1}>
        <header>
          <div>
            <p className="sk-example">업로드 한도 실험</p>
            <h2 id="sk-workbench-title">앱이 본 업로드 한도</h2>
          </div>
        </header>

        <fieldset>
          <legend className="sr-only">실험 조작</legend>
          <button className="sk-request" type="button" data-home-request ref={requestButton} suppressHydrationWarning onClick={() => move('request')}>요청 보내기 <span aria-hidden="true">→</span></button>
          <dl className="sk-readouts">
            <div>
              <dt>서버가 정한 한도</dt>
              <dd>{displayValue(state.origin)}</dd>
            </div>
            <div>
              <dt>앱이 보관한 응답</dt>
              <dd>
                {state.stored === null ? '없음' : displayValue(state.stored)}
                {state.stored !== null && <span>{state.fresh ? '보관 기한 남음' : '보관 기한 끝남'}</span>}
              </dd>
            </div>
          </dl>
          <div className="sk-output" role="status" aria-atomic="true">
            <span>앱에 표시된 한도</span>
            <strong>{displayValue(state.stored)}</strong>
            {state.result !== 'idle' && <span className="sk-request-route">
              {state.result === 'server' ? '서버까지 다녀왔어요' : '기기 안에서 응답했어요'}
            </span>}
            <p>{responseReason} <span className="sk-count">서버 요청 {state.requests}회</span></p>
          </div>

          <div className="sk-controls">
            <button onClick={() => move('edit')} disabled={state.result === 'idle' || state.origin === 'after'}>50 MB로 바꾸기</button>
            <button onClick={() => move('expire')} disabled={!state.fresh}>보관 기한 끝내기</button>
          </div>
          <p className="sk-next" aria-live="polite">{nextStep}</p>
          <div className="sk-actions">
            <button className="sk-save" onClick={save} disabled={state.result === 'idle'}><span aria-hidden="true">✦</span> 내 별에 담기</button>
            <button className="sk-reset" disabled={state.result === 'idle'} onClick={() => {
              updateCondition(initialState('cache'))
              setFace('focus')
              setSaveMessage('')
            }}>초기화</button>
            <a href={details} onClick={(event) => {
              if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
              const href = cacheExplanationHref(current.current)
              if (href === details) return
              event.preventDefault()
              location.assign(href)
            }}>원리 읽기 <span aria-hidden="true">→</span></a>
          </div>
        </fieldset>
        <p className="sk-feedback" role="status">
          {saveMessage} {face === 'success' && <>
            <a href={`/orbit/private#learn/cache/${cacheQuestion}/saved`}>저장한 조건 열기 →</a>
            <a href={`/orbit/private#learn/cache/${cacheQuestion}/saved/review`}>이 조건으로 복습하기 →</a>
          </>}
        </p>
        <a className="sk-workbench-next" href="/learn/web-request">응답을 보관하지 않았을 때 웹 요청이 가는 길 →</a>
        <noscript><p>이 실험을 하려면 JavaScript를 켜 주세요. <a href={details}>캐시의 원리 읽기 →</a></p></noscript>
      </section>
    </div>
  )
}
