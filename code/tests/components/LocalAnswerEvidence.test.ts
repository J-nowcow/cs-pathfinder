import { describe, expect, it } from 'vitest'
import published from '../../scripts/starskein-public-references.json'
import { findPublicReference } from '../../src/components/home/public-reference-notes'

const optionalChaining = {
  id: 'js-optional-chaining',
  title: 'MDN · Optional chaining (?.)',
  url: 'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Optional_chaining#description',
}

describe('official summaries in the device answer', () => {
  it('keeps an operator and its conditions together in the preview', () => {
    const reference = findPublicReference(optionalChaining)
    expect(reference?.preview).toBe(
      '?. 앞의 값이 null 또는 undefined이면 접근이나 호출을 건너뛰고 undefined를 돌려준다. 존재하는 값이 함수가 아니면 ?.()는 여전히 TypeError를 일으킨다.',
    )
    expect(reference?.rest).toBe('한 표현식에서 끊기지 않은 체인에만 이 규칙이 이어진다.')
  })

  it('requires the selected reference identity and ignores arbitrary payload text', () => {
    expect(findPublicReference({ ...optionalChaining, id: 'star:private' })).toBeUndefined()
    expect(findPublicReference({ ...optionalChaining, title: 'Unverified citation' })).toBeUndefined()
    expect(findPublicReference({ ...optionalChaining, url: '/q/17' })).toBeUndefined()
    const packet = { ...optionalChaining, fact: 'This is an unchecked statement.' }
    expect(findPublicReference(packet)?.note).not.toContain(packet.fact)
  })

  it('looks up the existing public catalog across domains', () => {
    for (const source of published) {
      const result = findPublicReference(source)
      expect(result?.note, source.id).toBe(source.note)
      expect([result?.preview, result?.rest].filter(Boolean).join(' '), source.id).toBe(source.note)
      expect(result?.preview.length, source.id).toBeLessThanOrEqual(230)
    }
  })
})
