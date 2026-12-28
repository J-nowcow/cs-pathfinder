'use client'

import { useEffect, useState } from 'react'
import type { AnswerTurn } from './useLocalHomeAnswer'

type Sources = NonNullable<AnswerTurn['evidence']>['sources']
type PublicLookup = typeof import('./public-reference-notes')['findPublicReference']

function SourceLink({ source }: { source: Pick<Sources[number], 'url' | 'title'> }) {
  return <a href={source.url} target="_blank" rel="noopener noreferrer">
    {source.title} <span className="sr-only">(새 탭)</span>
  </a>
}

export function LocalAnswerEvidence({ sources }: { sources: Sources }) {
  const [findPublicReference, setLookup] = useState<PublicLookup | null>()
  const hasPublicLinks = sources.some(source => source.url.startsWith('https://'))
  useEffect(() => {
    if (!hasPublicLinks) return
    let active = true
    import('./public-reference-notes').then(({ findPublicReference }) => {
      if (active) setLookup(() => findPublicReference)
    }, () => {
      if (active) setLookup(null)
    })
    return () => { active = false }
  }, [hasPublicLinks])

  const items = sources.map(source => ({ source, reference: findPublicReference?.(source) }))
  const [first, ...otherReferences] = items.flatMap(({ reference }) => reference ? [reference] : [])
  const otherLinks = items.filter(({ source, reference }) => !reference &&
    (findPublicReference !== undefined || !source.url.startsWith('https://')))

  return <>
    <details className="sk-ai-history sk-ai-evidence sk-ai-evidence-legacy">
      <summary>AI에 건넨 참고 자료 {sources.length}개</summary>
      <ul>{sources.map(source => <li key={source.id}>
        <SourceLink source={source} />
        <span>{source.url.startsWith('/') ? '별타래 풀이' : '공식 문서'} · {source.fact ?? source.summary}</span>
      </li>)}</ul>
    </details>
    <div className="sk-ai-reference-links">
      {first && <aside className="sk-ai-reference" aria-label="공식 자료에서 확인할 점">
        <p className="sk-ai-reference-label">
          <strong>공식 자료에서 확인할 점</strong> <span>· 별타래가 미리 정리한 요약이에요.</span>
        </p>
        <p className="sk-ai-reference-text">{first.preview}</p>
        <SourceLink source={first} />
        {(first.rest || otherReferences.length > 0) && <details className="sk-ai-history">
          <summary>참고 자료 더 보기</summary>
          {first.rest && <p className="sk-ai-reference-text">{first.rest}</p>}
          {otherReferences.map(reference => <div key={reference.id} className="sk-ai-other-reference">
            <SourceLink source={reference} />
            <p className="sk-ai-reference-text">{reference.note}</p>
          </div>)}
        </details>}
      </aside>}
      {otherLinks.length > 0 && <details className="sk-ai-history sk-ai-evidence">
        <summary>AI에 건넨 {otherLinks.every(({ source }) => source.url.startsWith('/')) ? '별타래 풀이' : '다른 참고 링크'} {otherLinks.length}개</summary>
        <ul>{otherLinks.map(({ source }) => <li key={source.id}><SourceLink source={source} /></li>)}</ul>
      </details>}
    </div>
  </>
}
