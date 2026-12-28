// @vitest-environment happy-dom
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'
import { render, screen, cleanup, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SiteHeader } from '@/components/SiteHeader'
import navigation from '../../site-navigation.json'

/**
 * 헤더의 바깥으로 나가는 두 곳.
 *
 * 문의는 처음에 GitHub 이슈였다. 계정이 없으면 아예 못 쓴다는 것이 뒤늦게
 * 걸려서 메일로 바꿨다. 바뀐 게 주소 하나라 조용히 되돌아가기 쉬운 종류다.
 */
let pathname = '/'
vi.mock('next/navigation', () => ({ usePathname: () => pathname }))

/*
 * 계정 자리는 세션을 물어본다. 안 막으면 시험이 진짜 서버로 요청을 보내고
 * ECONNREFUSED가 쌓인다 — 통과는 하지만 실패가 로그에 묻힌다.
 * 여닫는 것 자체는 AuthMenu.test.tsx에서 잰다. 여기서는 자리만 본다.
 */
vi.mock('@/lib/auth/client', () => ({
  authClient: {
    useSession: () => ({ data: null, isPending: false }),
    signOut: vi.fn(),
    signIn: { social: vi.fn() },
  },
}))

afterEach(cleanup)

describe('SiteHeader · 바깥 링크', () => {
  beforeEach(() => { pathname = '/questions' })
  /*
   * 문의는 글자다.
   *
   * 봉투 그림이었을 때 "눌러도 안 먹는다"는 말이 나왔다. 링크는 멀쩡했고,
   * 기본 메일 앱이 없으면 브라우저가 조용히 아무것도 안 하는 것이었다.
   * 그림으로는 "누르면 무언가 열린다"가 안 읽힌다.
   */
  it('문의는 글자로 보이고 눌러야 열린다', () => {
    render(<SiteHeader />)
    const btn = screen.getByRole('button', { name: '문의' })
    expect(btn.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByRole('menu')).toBeNull()
    expect(btn.className).toContain('focus-visible:outline-2')
  })

  /*
   * 두 갈래를 다 준다. GitHub 계정이 없는 사람도, 메일 앱이 없는 사람도
   * 막히지 않아야 한다. **주소는 글자로 보여준다** — mailto:만 걸어두면
   * 메일 앱이 없는 사람에게는 아무 일도 안 일어난다.
   */
  it('열면 GitHub 이슈와 메일 주소가 함께 나온다', async () => {
    render(<SiteHeader />)
    await userEvent.click(screen.getByRole('button', { name: '문의' }))

    expect(screen.getByRole('menuitem', { name: /GitHub/ }).getAttribute('href')).toContain(
      '/issues/new',
    )
    expect(screen.getByText('wkdgusdn0321@naver.com')).toBeTruthy()
    expect(screen.getByRole('menuitem', { name: /메일 앱/ }).getAttribute('href')).toContain(
      'mailto:wkdgusdn0321@naver.com',
    )
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: /GitHub/ })),
    )
  })

  /* 메일 주소로 새 탭을 열면 그 탭이 빈 화면으로 남아 사람이 직접 닫아야 한다 */
  it('메일은 새 탭을 열지 않는다', async () => {
    render(<SiteHeader />)
    await userEvent.click(screen.getByRole('button', { name: '문의' }))
    expect(screen.getByRole('menuitem', { name: /메일 앱/ }).getAttribute('target')).toBeNull()
  })

  /* 닫는 길이 없으면 한 번 연 사람이 갇힌다 */
  it('Esc로 닫힌다', async () => {
    render(<SiteHeader />)
    const trigger = screen.getByRole('button', { name: '문의' })
    await userEvent.click(trigger)
    expect(screen.getByRole('menu')).toBeTruthy()
    screen.getByRole('menuitem', { name: /GitHub/ }).focus()
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).toBeNull()
    await waitFor(() => expect(document.activeElement).toBe(trigger))
  })

  it('바깥을 누르면 문의 버튼으로 초점이 돌아간다', async () => {
    render(<SiteHeader />)
    const trigger = screen.getByRole('button', { name: '문의' })
    await userEvent.click(trigger)
    await userEvent.click(document.body)
    await waitFor(() => expect(document.activeElement).toBe(trigger))
  })


})

describe('SiteHeader · 공통 탐색', () => {
  it.each([
    ['/', null],
    ['/questions', '질문·연습'],
    ['/map', '질문·연습'],
    ['/learn/web-request', '실험'],
    ['/learn/db-connections', '실험'],
    ['/learn/engineer/concurrency', '실험'],
    ['/learn/library', '내 기록'],
    ['/me', '내 기록'],
    ['/learn/certificate/keys', '자료'],
  ])('%s에서 같은 메뉴와 해당 위치를 표시한다', (href, current) => {
    pathname = href
    const { container } = render(<SiteHeader />)
    const links = [...container.querySelectorAll('.ss-nav a')]
    expect(links.map(a => [a.textContent, a.getAttribute('href')])).toEqual(
      navigation.links.map(link => [link.label, link.href]),
    )
    expect(links.find(a => a.hasAttribute('aria-current'))?.textContent ?? null).toBe(current)
    expect(screen.getByRole('link', { name: navigation.home }).getAttribute('href')).toBe('/')
  })

  it('홈 해시와 뒤로 이동할 때 현재 메뉴가 하나만 표시된다', async () => {
    pathname = '/'
    const { container } = render(<SiteHeader />)
    for (const hash of ['#questions', '#my-learning', '']) {
      history.replaceState(null, '', '/' + hash)
      window.dispatchEvent(new PopStateEvent('popstate'))
      await waitFor(() => {
        const selected = container.querySelectorAll('.ss-mobile-nav [aria-current]')
        expect([...selected].map(link => link.textContent)).toEqual(
          hash === '#questions' ? ['질문·연습'] : hash ? ['내 기록'] : [],
        )
        expect(screen.getByRole('link', { name: navigation.home }).hasAttribute('aria-current')).toBe(!hash)
      })
    }
  })

  it.each([
    ['/', undefined], ['/learn/web-request', '탐색'], ['/learn/resources', '탐색'],
    ['/map', '탐색'], ['/learn/progress', '내 학습'], ['/me', '내 학습'],
  ])('groups the desktop header according to the destination %s', (href, selected) => {
    pathname = href
    const { container } = render(<SiteHeader />)
    const nav = container.querySelector('.ss-desktop-nav')!
    expect([...nav.querySelectorAll('a.ss-explore, summary')].map(item => item.textContent)).toEqual(['탐색', '내 학습'])
    expect(nav.querySelector('a.ss-explore')?.getAttribute('href')).toBe('/orbit#topics')
    expect(nav.querySelector('[aria-current]')?.textContent).toBe(selected)
    expect(nav.querySelector('a[href="/learn/db-connections"]')).toBeNull()
    expect(nav.querySelector('a[href="/orbit/private#stars"]')).toBeTruthy()
    expect(nav.querySelector('a[href="/learn/progress#previous-records"]')).toBeTruthy()
    expect(screen.getByRole('link', { name: navigation.search.label }).getAttribute('href'))
      .toBe(href === '/' ? '#ask-a-question' : '/orbit#search')
  })

  it('CS 화면의 로그인 기능을 유지한다', () => {
    pathname = '/questions'
    render(<SiteHeader />)
    expect(screen.getByRole('button', { name: 'Google로 로그인' })).toBeTruthy()
  })
})
