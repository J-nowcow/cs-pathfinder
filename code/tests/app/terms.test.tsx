// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import TermsPage from '../../src/app/(site)/terms/page'

afterEach(cleanup)

it('이용약관에 공식 문의 주소와 메일 링크를 표시한다', () => {
  render(<TermsPage />)

  const contact = screen.getByRole('link', { name: 'changhw93@gmail.com' })
  expect(contact.getAttribute('href')).toBe('mailto:changhw93@gmail.com')
})
