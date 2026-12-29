// @vitest-environment happy-dom
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { SiteFooter } from '@/components/SiteFooter'

afterEach(cleanup)

describe('바닥글', () => {
  it('keeps the terms link and omits the retired privacy link', () => {
    render(<SiteFooter />)
    expect(screen.getByRole('link', { name: '이용약관' }).getAttribute('href')).toBe('/terms')
    expect(screen.queryByRole('link', { name: '개인정보처리방침' })).toBeNull()
  })

  it('모든 링크가 최소 24px 높이를 확보한다', () => {
    render(<SiteFooter />)
    for (const link of screen.getAllByRole('link')) {
      expect(link.className).toContain('min-h-6')
      expect(link.className).toContain('focus-visible:outline-2')
    }
  })
})
