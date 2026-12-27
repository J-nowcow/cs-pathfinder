'use client'

import { useEffect, useState } from 'react'
import { PREVIOUS_SITE_ORIGIN, PUBLIC_SITE_ORIGIN } from '@/lib/site'
import {
  changeState,
  initialState,
  InvalidStarsError,
  questionFor,
  readSavedStars,
  saveStar,
  storageKey,
  type CacheState,
  type Star,
} from '../../../orbit-search/src/model.js'

const details = '/orbit/learn/cache/expiry'
const starsPath = '/orbit/private#stars'
const cacheQuestion = 'expiry'
const displayValue = (value: CacheState['stored']) =>
  value === 'before' ? '10 MB' : value === 'after' ? '50 MB' : '아직 없음'

function lastStarName(star: Star) {
  return questionFor(star.topic, star.question)?.text
}
function starPath(star: Star) {
  return `/orbit/private#learn/${star.topic}/${star.question}/saved`
}

export function CacheWorkbench() {
  const [state, setState] = useState(() => initialState('cache'))
  const [lastStar, setLastStar] = useState<Star>()
  const [onNewOrigin, setOnNewOrigin] = useState(false)
  const [storageAvailable, setStorageAvailable] = useState(true)
  const [saveMessage, setSaveMessage] = useState('')
  const [face, setFace] = useState<'focus' | 'discovery' | 'success'>('focus')

  useEffect(() => {
    const refresh = () => {
      const storage = readSavedStars(() => localStorage)
      setLastStar(storage.entries.at(-1))
      setStorageAvailable(storage.available)
    }
    const onStorage = (event: StorageEvent) => {
      if (event.key === storageKey || event.key === null) refresh()
    }
    refresh()
    setOnNewOrigin(window.location.origin === PUBLIC_SITE_ORIGIN)
    window.addEventListener('storage', onStorage)
    window.addEventListener('pageshow', refresh)
    return () => {
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('pageshow', refresh)
    }
  }, [])

  const move = (action: 'edit' | 'expire' | 'request') => {
    const next = changeState('cache', state, action)
    const revealed = next.stored !== next.origin || next.stored !== state.stored
    setFace(action === 'request' && revealed ? 'discovery' : 'focus')
    setState(next)
    setSaveMessage('')
  }

  const save = () => {
    try {
      const changed = saveStar(localStorage, 'cache', cacheQuestion, state)
      setLastStar(readSavedStars(() => localStorage).entries.at(-1))
      setStorageAvailable(true)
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
      ? '앱이 보관하던 응답을 다시 썼어요.'
      : '서버에서 설정값을 읽어 응답을 보관했어요.'

  return (
    <div className="sk-stage">
      <div className="sk-story">
        <p className="sk-tag">개발하다 생긴 궁금증을 작은 실험으로</p>
        <h1 id="sk-title">값을 바꿨는데 <br />왜 그대로일까?</h1>
        <p className="sk-dek">앱이 예전 업로드 한도를 보여 줄 때가 있어요. 요청을 보내고 서버 값을 바꿔 이유를 찾아봐요.</p>
        <div className="sk-companion" aria-hidden="true">
          <img src={`/orbit/assets/loop-${face}.webp`} width="720" height="480" alt="" />
        </div>
        <div className="sk-resume">
          {lastStar ? (
            <a href={starPath(lastStar)}><span>✦</span><div><strong>저장한 실험 이어하기</strong><small>{lastStarName(lastStar)}</small></div><span aria-hidden="true">→</span></a>
          ) : (
            <a href={starsPath}><span>✧</span><div><strong>내 별자리</strong><small>{!storageAvailable ? '저장 공간을 확인해 주세요' : '이 브라우저에 담은 조건'}</small></div><span aria-hidden="true">→</span></a>
          )}
        </div>
        {onNewOrigin && !lastStar && <a className="sk-previous-star" href={`${PREVIOUS_SITE_ORIGIN}${starsPath}`} rel="noreferrer">이전 주소에 담은 별 열기 →</a>}
      </div>
      <section className="sk-workbench" id="experiment" aria-labelledby="sk-workbench-title" tabIndex={-1}>
        <header>
          <div>
            <p className="sk-example">캐시 실험 · 예시 API</p>
            <h2 id="sk-workbench-title">앱이 본 업로드 한도</h2>
          </div>
        </header>

        <fieldset>
          <legend className="sr-only">실험 조작</legend>
          <button className="sk-request" onClick={() => move('request')}>요청 보내기 <span aria-hidden="true">→</span></button>
          <dl className="sk-readouts">
            <div>
              <dt>서버 설정</dt>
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
            <span>마지막 응답</span>
            <strong>{displayValue(state.stored)}</strong>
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
              setState(initialState('cache'))
              setFace('focus')
              setSaveMessage('')
            }}>초기화</button>
            <a href={details}>원리 읽기 <span aria-hidden="true">→</span></a>
          </div>
        </fieldset>
        <p className="sk-feedback" role="status">
          {saveMessage} {face === 'success' && <a href={`/orbit/private#learn/cache/${cacheQuestion}/saved`}>저장한 조건 열기 →</a>}
        </p>
        <noscript><p>이 실험을 하려면 JavaScript를 켜 주세요. <a href={details}>캐시의 원리 읽기 →</a></p></noscript>
      </section>
    </div>
  )
}
