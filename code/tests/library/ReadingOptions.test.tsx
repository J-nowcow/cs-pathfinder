// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import { renderToString } from 'react-dom/server'
import { afterEach, expect, it } from 'vitest'
import { ReadingOptions } from '@/components/library/ReadingOptions'

afterEach(() => {
  cleanup()
  localStorage.clear()
  delete document.documentElement.dataset.studySize
})

it('renders recovery guidance before JavaScript can activate reading settings', () => {
  const html = renderToString(<ReadingOptions />)
  expect(html).toContain('이 페이지를 새로고침해 주세요.')
  expect(html).not.toContain('<button')
})

it('replaces recovery guidance with working controls and restores the saved reading size', () => {
  localStorage.setItem('pathfinder.reading.v1', JSON.stringify({ version: 1, size: 22 }))
  render(<ReadingOptions />)
  expect(screen.queryByText(/새로고침/)).toBeNull()
  expect(screen.getByRole('button', { name: '더 크게' }).getAttribute('aria-pressed')).toBe('true')
  expect(document.documentElement.dataset.studySize).toBe('22')
})
