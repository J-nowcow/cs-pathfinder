// @vitest-environment happy-dom
import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DeskAppearance } from '@/components/library/DeskAppearance'
beforeEach(() => localStorage.clear())
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})
const subject = () => (
  <div className="study-desk">
    <DeskAppearance />
  </div>
)
describe('서재의 밝기는 CS 설정과 따로 저장한다', () => {
  it('서재는 사이트 밝기를 따르고 따로 고른 배경을 복원한다', async () => {
    localStorage.setItem('csqt.theme', 'dark')
    document.documentElement.dataset.theme = 'dark'
    const view = render(subject())
    expect(
      view.container.firstElementChild?.getAttribute('data-appearance'),
    ).toBe(null)
    await userEvent
      .setup()
      .selectOptions(screen.getByRole('combobox', { name: '자료 화면 배경' }), 'dark')
    expect(
      view.container.firstElementChild?.getAttribute('data-appearance'),
    ).toBe('dark')
    view.unmount()
    const second = render(subject())
    expect(
      second.container.firstElementChild?.getAttribute('data-appearance'),
    ).toBe('dark')
    expect(localStorage.getItem('csqt.theme')).toBe('dark')
    expect(document.documentElement.dataset.theme).toBe('dark')
    await userEvent.selectOptions(screen.getByRole('combobox'), '')
    expect(second.container.firstElementChild?.hasAttribute('data-appearance')).toBe(false)
    expect(localStorage.getItem('csqt.theme')).toBe('dark')
  })
  it('저장이 거절돼도 화면의 밝기는 바꾸고 저장 한계를 알린다', async () => {
    vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => {
      throw Error('blocked')
    })
    const view = render(subject())
    await userEvent
      .setup()
      .selectOptions(screen.getByRole('combobox', { name: '자료 화면 배경' }), 'dark')
    expect(
      view.container.firstElementChild?.getAttribute('data-appearance'),
    ).toBe('dark')
    expect(screen.getByRole('status').textContent).toContain(
      '저장하지 못했어요',
    )
  })
})
