import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

describe('이용약관 링크', () => {
  const source = readFileSync('src/app/(site)/terms/page.tsx', 'utf8')

  it('keeps the same email contact as the contact menu', () => {
    const menu = readFileSync('src/components/ContactMenu.tsx', 'utf8')
    const termsAddress = source.match(/const CONTACT = '([^']+)'/)?.[1]
    const menuAddress = menu.match(/const MAIL = '([^']+)'/)?.[1]
    expect(Boolean(termsAddress) && termsAddress === menuAddress).toBe(true)
    expect(source.includes('href={`mailto:${CONTACT}`}')).toBe(true)
    expect(menu.includes('href={`mailto:${MAIL}?subject=${SUBJECT}`}')).toBe(true)
  })

  it('화면의 모든 링크가 키보드 초점을 표시한다', () => {
    const links = [...source.matchAll(/<a\b[\s\S]*?>/g)].map((match) => match[0])
    expect(links.length).toBeGreaterThan(0)
    for (const link of links) expect(link).toContain('focus-visible:outline-2')
  })
})
