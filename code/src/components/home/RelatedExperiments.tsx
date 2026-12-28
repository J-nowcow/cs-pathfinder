'use client'

import { useLayoutEffect, useRef, useState } from 'react'
import { changeState, gitPointers, homeQuestions, initialState, relatedExperimentHref, relatedHomeState, searchProject, type GitState, type RagState } from '../../../orbit-search/src/model.js'
import { useWorkbenchStar } from './useWorkbenchStar'

function CommitGraph({ state }: { state: GitState }) {
  const { main, feature } = gitPointers(state)
  const count = Math.min(4, state.commits)
  const x = 203
  const y = 126
  const points = Array.from({ length: count }, (_, index) => ({
    x: 470 + index * 76,
    y: 174,
    label: index === count - 1 ? feature : 'C' + (state.commits - count + index + 2),
  }))
  const target = points.at(-1) ?? { x, y }
  const summary = state.commits === 0
    ? '두 브랜치가 같은 커밋을 가리켜요.'
    : '팀 브랜치는 C1에 그대로 있고 작업 브랜치만 새 커밋을 가리켜요.'

  return (
    <div className="sk-visual sk-topic-visual sk-git-visual">
      <svg className="sk-git-graph" viewBox="0 0 800 262" aria-hidden="true">
        <path className="sk-orbit-guide" d="M79 126h651M203 17v209" />
        <circle className="sk-orbit-guide" cx={x} cy={y} r="34" />
        <circle className="sk-orbit-guide" cx={x} cy={y} r="56" />
        {count > 0 && <path className="sk-commit-path" d={`M ${x} ${y} C 290 126 317 174 470 174 H ${target.x}`} />}
        {state.commits > count && <g className="sk-commit-gap">
          <circle cx="326" cy="166" r="13" /><text x="326" y="167">…</text>
        </g>}
        <path className="sk-main-pointer" d="M203 68v41m-4-5 4 5 4-5" />
        <g className="sk-main-label">
          <text x={x} y="33" className="sk-pointer-note">팀 브랜치</text>
          <text x={x} y="55" className="sk-pointer-name">main</text>
        </g>
        <g className="sk-feature-label" transform={`translate(${target.x} ${target.y})`}>
          <path className="sk-feature-pointer" d="M0 48V17m-4 5 4-5 4 5" />
          <text x="0" y="63" className="sk-pointer-name">feature</text>
          <text x="0" y="81" className="sk-pointer-note">작업 브랜치</text>
        </g>
        {[{ x, y, label: main }, ...points].map(point => (
          <g key={point.label} className="sk-commit" data-tip={point.label === feature}
            transform={`translate(${point.x} ${point.y})`}>
            <circle r="12" />
            <path d="M0-8 2-2 8 0 2 2 0 8-2 2-8 0-2-2Z" />
            <text x="18" y="-12">{point.label}</text>
          </g>
        ))}
      </svg>
      <p className="sk-visual-note" role="status" aria-atomic="true">
        <span className="sr-only">main은 {main}, feature는 {feature}예요. </span>{summary}
      </p>
    </div>
  )
}

type Heading = { id: string; text: string }
type WorkbenchProps<Topic> = { onTip?: (topic: Topic, tip: string) => void; heading?: Heading }

export function GitWorkbench({ onTip, heading }: WorkbenchProps<'git'>) {
  const [state, setState] = useState(() => initialState('git'))
  const current = useRef(state)
  const star = useWorkbenchStar({ topic: 'git', question: heading ? homeQuestions.git.id : 'main', state },
    state.commits > 0 && state.commits < Number.MAX_SAFE_INTEGER)

  useLayoutEffect(() => {
    const previous = relatedHomeState('git', history.state?.homeGit)
    if (previous) {
      current.current = previous
      setState(previous)
    }
  }, [])

  const tip = state.commits === 0
    ? '커밋을 하나 추가해 두 브랜치가 어디를 가리키는지 보세요.'
    : '커밋을 추가한 뒤에도 main은 왜 C1을 가리킬까요?'
  useLayoutEffect(() => { onTip?.('git', tip) }, [onTip, tip])

  function update(next: GitState) {
    current.current = next
    setState(next)
    star.clear()
    history.replaceState({ ...history.state, homeGit: { topic: 'git', state: next } }, '')
  }

  return (
    <section className="sk-workbench" aria-labelledby={heading?.id}>
      <h2 id={heading?.id} tabIndex={heading ? -1 : undefined}>{heading?.text ?? '내가 바꾼 코드가 팀 코드도 바꿀까?'}</h2>
      {heading && <p className="sk-instruction">내 브랜치(작업 갈래)에 변경을 기록하고 팀 브랜치가 어디를 가리키는지 보세요.</p>}
      <CommitGraph state={state} />
      <div className="sk-controls">
        <button className="sk-primary" type="button" onClick={() => update(changeState('git', current.current, 'commit'))}>내 작업에 커밋 추가</button>
        {(!heading || state.commits > 0) && star.button}
      </div>
      {(!heading || state.commits > 0) && <div className="sk-bottom sk-topic-bottom">
        <a href="/orbit/learn/git/intro">브랜치 기초 읽기</a>
        <div className="sk-actions">
          {!heading && <button className="sk-reset" type="button" onClick={() => update(initialState('git'))} disabled={state.commits === 0}>초기화</button>}
          <a href={relatedExperimentHref('git', state)}>전체 실험과 원리 읽기 <span aria-hidden="true">↗</span></a>
        </div>
      </div>}
      {star.feedback}
    </section>
  )
}

function DocumentFlow({ state }: { state: RagState }) {
  const source = searchProject(state.document)
  const used = searchProject(state.indexed)
  const matches = state.document === state.indexed

  return (
    <div className="sk-visual sk-topic-visual sk-document-visual" data-matches={matches}>
      <ol className="sk-doc-flow">
        <li className="sk-doc-source">
          <div className="sk-doc-illustration" aria-hidden="true">
            <svg viewBox="0 0 112 85">
              <path className="sk-doc-silhouette" d="M32 10h33l17 17v50H32z" />
              <path className="sk-doc-stroke" d="M65 10v17h17M43 37h24M43 46h27M43 55h14" />
              <path className="sk-doc-stroke" d="m62 62 16-16 6 6-16 16-8 2z" />
            </svg>
          </div>
          <strong>원본 README</strong>
          <small>{state.document === 'before' ? '수정 전' : '수정 후'}</small>
          <code>{source.command}</code>
        </li>
        <li className="sk-doc-index">
          <div className="sk-doc-illustration" aria-hidden="true">
            <svg viewBox="0 0 112 85">
              <path className="sk-doc-silhouette sk-doc-stack" d="M24 18h46v54H24zM30 12h46v54H30z" />
              <path className="sk-doc-silhouette" d="M36 6h34l12 12v43H36z" />
              <path className="sk-doc-stroke" d="M70 6v12h12M46 26h22M46 35h18" />
              <circle className="sk-doc-silhouette sk-doc-lens" cx="73" cy="51" r="13" />
              <path className="sk-doc-stroke" d="m83 61 10 10" />
            </svg>
          </div>
          <strong>검색에 쓰이는 사본</strong>
          <small>{state.indexed === 'before' ? '수정 전 사본' : '수정 후 사본'}</small>
        </li>
        <li className="sk-doc-answer">
          <div className="sk-doc-illustration" aria-hidden="true">
            <svg viewBox="0 0 112 85">
              <path className="sk-doc-silhouette" d="M20 17h69v45H48L36 73V62H20z" />
              <path className="sk-doc-stroke" d="m34 32 9 8-9 8m17 0h18" />
              <path className="sk-doc-spark" d="m88 6 3 8 8 3-8 3-3 8-3-8-8-3 8-3z" />
            </svg>
          </div>
          <strong>예시 답변</strong>
          <small>프로젝트를 어떻게 실행해?</small>
          <code>{used.command}</code>
        </li>
      </ol>
      <p className="sk-visual-note" role="status" aria-atomic="true">
        {matches ? '검색 사본이 현재 README와 같아요.' : 'README는 바뀌었지만 답변은 아직 예전 사본을 참고해요.'}
        <span className="sr-only"> 원본 실행 명령은 {source.command}, 예시 답변은 {used.command}예요.</span>
      </p>
    </div>
  )
}

export function RagWorkbench({ onTip, heading }: WorkbenchProps<'rag'>) {
  const [state, setState] = useState(() => initialState('rag'))
  const current = useRef(state)
  const matches = state.document === state.indexed
  const star = useWorkbenchStar({ topic: 'rag', question: heading ? homeQuestions.rag.id : 'update', state },
    state.document !== 'before' || state.indexed !== 'before')

  useLayoutEffect(() => {
    const previous = relatedHomeState('rag', history.state?.homeRag)
    if (previous) {
      current.current = previous
      setState(previous)
    }
  }, [])

  const tip = !matches ? '검색 자료를 갱신해 보세요. 이번에는 어떤 명령이 나올까요?'
    : state.document === 'before' ? '안내 문서를 바꿔도 답변이 바뀌는지 확인해 보세요.'
    : '언제 답변이 바뀌었나요? 문서 수정과 검색 자료 갱신을 비교해 보세요.'
  useLayoutEffect(() => { onTip?.('rag', tip) }, [onTip, tip])

  function update(next: RagState) {
    current.current = next
    setState(next)
    star.clear()
    history.replaceState({ ...history.state, homeRag: { topic: 'rag', state: next } }, '')
  }

  return (
    <section className="sk-workbench" aria-labelledby={heading?.id}>
      <h2 id={heading?.id} tabIndex={heading ? -1 : undefined}>{heading?.text ?? '문서를 고쳤는데 AI는 왜 옛날 답을 할까?'}</h2>
      {heading && <p className="sk-instruction">프로젝트 안내 문서를 고친 뒤 예시 답변에 어떤 실행 명령이 나오는지 보세요.</p>}
      <DocumentFlow state={state} />
      <div className="sk-controls">
        {heading ? <button className="sk-primary" type="button"
          aria-disabled={state.document === 'after' && matches}
          onClick={() => {
            if (state.document === 'before') update(changeState('rag', current.current, 'after'))
            else if (!matches) update(changeState('rag', current.current, 'index'))
          }}>{state.document === 'before' ? '안내 문서 바꾸기' : '바뀐 문서를 검색에 반영'}</button>
          : <>
            <button className="sk-primary" type="button" onClick={() => update(changeState('rag', current.current, 'after'))} disabled={state.document === 'after'}>안내 문서 바꾸기</button>
            <button type="button" onClick={() => update(changeState('rag', current.current, 'index'))} disabled={matches}>검색 자료 갱신</button>
          </>}
        {(!heading || state.document === 'after') && star.button}
      </div>
      {(!heading || state.document === 'after') && <div className="sk-bottom sk-topic-bottom">
        <a href="/orbit/learn/rag/intro">AI가 문서를 찾는 과정 읽기</a>
        <div className="sk-actions">
          {!heading && <button className="sk-reset" type="button" onClick={() => update(initialState('rag'))} disabled={state.document === 'before' && matches}>초기화</button>}
          <a href={relatedExperimentHref('rag', state)}>전체 실험과 원리 읽기 <span aria-hidden="true">↗</span></a>
        </div>
      </div>}
      {star.feedback}
    </section>
  )
}
