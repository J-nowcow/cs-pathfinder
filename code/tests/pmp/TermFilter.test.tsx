// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { PmpTermFilter } from '@/components/pmp/PmpTermFilter'

afterEach(() => {
  cleanup()
  history.replaceState(null, '', '/')
})

function testTerms() {
  return render(<PmpTermFilter>
    <div id="pmp-term-Output"><dt>Output</dt><dd><p>Deliverable</p></dd></div>
    <div id="pmp-term-Risk"><dt>Risk</dt><dd><p>Variable</p></dd></div>
  </PmpTermFilter>)
}

it('reveals an exact bookmark without scrolling back there when the user clears the field', () => {
  history.replaceState(null, '', '/learn/pmp/terms#pmp-term-Output')
  const scroll = vi.fn()
  const original = HTMLElement.prototype.scrollIntoView
  HTMLElement.prototype.scrollIntoView = scroll
  try {
    testTerms()
    expect(scroll).toHaveBeenCalledTimes(1)
    const input = screen.getByRole('searchbox')
    fireEvent.input(input, { target: { value: 'Risk' } })
    expect(document.getElementById('pmp-term-Output')?.hidden).toBe(true)
    fireEvent.input(input, { target: { value: '' } })
    expect(document.getElementById('pmp-term-Output')?.hidden).toBe(false)
    expect(scroll).toHaveBeenCalledTimes(1)
  } finally {
    if (original) HTMLElement.prototype.scrollIntoView = original
    else Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView')
  }
})

it('restores the partial term from the fragment and follows subsequent bookmarks', () => {
  history.replaceState(null, '', '/learn/pmp/terms#find=Out')
  testTerms()
  const input = screen.getByRole('searchbox') as HTMLInputElement
  expect(input.value).toBe('Out')
  expect(document.getElementById('pmp-term-Risk')?.hidden).toBe(true)
  history.replaceState(null, '', '/learn/pmp/terms#find=Risk')
  fireEvent(window, new HashChangeEvent('hashchange'))
  expect(input.value).toBe('Risk')
  expect(document.getElementById('pmp-term-Risk')?.hidden).toBe(false)
})
