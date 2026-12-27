'use client'

import { useEffect, useState } from 'react'
import { PREVIOUS_SITE_ORIGIN, PUBLIC_SITE_ORIGIN } from '@/lib/site'
import {
  changeState,
  initialState,
  questionFor,
  readSavedStars,
  storageKey,
} from '../../../orbit-search/src/model.js'

import { savedStarsChanged } from './saved-stars-event'

function CacheReview() {
  const [expired, setExpired] = useState(false)
  const [guess, setGuess] = useState<'before' | 'after'>()
  const [result, setResult] = useState<'before' | 'after'>()

  function check() {
    const cached = changeState('cache', initialState('cache'), 'request')
    const edited = changeState('cache', cached, 'edit')
    const ready = expired ? changeState('cache', edited, 'expire') : edited
    setResult(changeState('cache', ready, 'request').stored ?? undefined)
  }

  return (
    <details className="sk-review">
      <summary>캐시 복습하기</summary>
      <p>앱이 10 MB 응답을 보관하고 있어요. 서버 값을 50 MB로 바꾼 뒤 요청하면 얼마가 돌아올까요?</p>
      <label className="sk-expiry"><input type="checkbox" checked={expired} onChange={event => {
        setExpired(event.target.checked)
        setGuess(undefined)
        setResult(undefined)
      }} /> 요청 전에 보관 기한 끝내기</label>
      <fieldset>
        <legend>다음 응답 예상하기</legend>
        <label><input type="radio" name="cache-prediction" checked={guess === 'before'} onChange={() => {
          setGuess('before')
          setResult(undefined)
        }} /> 10 MB</label>
        <label><input type="radio" name="cache-prediction" checked={guess === 'after'} onChange={() => {
          setGuess('after')
          setResult(undefined)
        }} /> 50 MB</label>
      </fieldset>
      <button type="button" disabled={!guess} onClick={check}>요청 보내고 확인</button>
      <p className="sk-review-result" role="status">{result && (guess === result ? '예상과 같아요. ' : '예상과 달라요. ')}{result === 'after'
        ? '50 MB가 돌아왔어요. 보관 기한이 끝나 서버 값을 새로 읽었어요.'
        : result === 'before' ? '10 MB가 돌아왔어요. 보관 기한이 남아 있어 이전 응답을 썼어요.' : ''}</p>
    </details>
  )
}

export function SavedExperiments() {
  const [saved, setSaved] = useState<ReturnType<typeof readSavedStars>>()
  const [newOrigin, setNewOrigin] = useState(false)

  useEffect(() => {
    const refresh = () => setSaved(readSavedStars(() => localStorage))
    const onStorage = (event: StorageEvent) => {
      if (event.key === storageKey || event.key === null) refresh()
    }
    refresh()
    setNewOrigin(window.location.origin === PUBLIC_SITE_ORIGIN)
    window.addEventListener('storage', onStorage)
    window.addEventListener('pageshow', refresh)
    window.addEventListener(savedStarsChanged, refresh)
    return () => {
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('pageshow', refresh)
      window.removeEventListener(savedStarsChanged, refresh)
    }
  }, [])

  const latest = saved?.entries.at(-1)
  return (
    <section className="sk-saved" aria-labelledby="sk-saved-title">
      <div className="sk-saved-main">
        <h3 id="sk-saved-title">이 브라우저의 내 별자리</h3>
        {latest ? (
          <>
            <p>가장 최근에 담은 실험</p>
            <a className="sk-latest" href={`/orbit/private#learn/${latest.topic}/${latest.question}/saved`}>
              {questionFor(latest.topic, latest.question)?.text} <span aria-hidden="true">→</span>
            </a>
          </>
        ) : saved?.available === false ? (
          <p>이 브라우저에 담은 별을 읽지 못했어요. 저장 설정을 확인해 주세요.</p>
        ) : saved && (
          <p>아직 담은 별이 없어요. <a href="#experiment">캐시 실험에서 조건을 바꿔 첫 별을 담아 보세요.</a></p>
        )}
        <a className="sk-all-stars" href="/orbit/private#stars">내 별자리 열기 →</a>
      </div>
      {latest && <CacheReview />}
      {newOrigin && <details className="sk-legacy-note">
        <summary>이전 주소에서 공부한 기록 열기</summary>
        <p>별과 학습 기록은 저장할 때 쓴 브라우저에서 이전 주소를 열면 찾을 수 있어요.</p>
        <a href={`${PREVIOUS_SITE_ORIGIN}/orbit/private#stars`} rel="noreferrer">이전 주소의 내 별자리</a>
        <a href={`${PREVIOUS_SITE_ORIGIN}/learn/library`} rel="noreferrer">이전 주소의 내 서재</a>
        <a href={`${PREVIOUS_SITE_ORIGIN}/learn/progress`} rel="noreferrer">이전 주소의 복습·기록</a>
        <a href={`${PREVIOUS_SITE_ORIGIN}/me#account`} rel="noreferrer">기존 계정과 CS 기록</a>
      </details>}
    </section>
  )
}
