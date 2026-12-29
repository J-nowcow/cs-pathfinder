import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

const page = readFileSync(
  new URL('../../src/app/(site)/questions/page.tsx', import.meta.url),
  'utf8',
)

const groups = readFileSync(new URL('../../src/components/QuestionGroups.tsx', import.meta.url), 'utf8')

describe('질문 목록의 모바일 분야 이동', () => {
  it('분야 칩을 한 줄로 스크롤해 본문을 여러 줄로 가리지 않는다', () => {
    expect(page).toContain('flex-nowrap')
    expect(page).toContain('overflow-x-auto')
    expect(page).toContain('sm:flex-wrap')
    expect(page).toContain('shrink-0 border-line')
    expect(groups).toContain('scroll-mt-32')
  })

  it('태그 필터도 폰에서 한 줄로 넘기고 넓은 화면에서만 펼친다', () => {
    expect(page).toContain('aria-label="태그"')
    expect(page).toContain('-mx-5 mt-3 flex flex-nowrap')
    expect(page).toContain('[scrollbar-width:none]')
    expect(page).toContain('sm:flex-wrap sm:overflow-visible')
    expect(page).toContain('relative shrink-0 rounded-full')
    expect(page).toContain('Number(b.name === activeTag) - Number(a.name === activeTag)')
  })
})
