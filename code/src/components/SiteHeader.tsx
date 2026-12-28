'use client'

import { usePathname } from 'next/navigation'
import { useEffect, useState, type MouseEvent } from 'react'
import navigation from '../../site-navigation.json'
import { ContactMenu } from '@/components/ContactMenu'
import { AuthMenu } from '@/components/AuthMenu'
import { ThemeToggle } from '@/components/ThemeToggle'

function currentSection(path: string, hash: string) {
  if (path === '/') {
    if (hash === '#questions') return 'questions'
    if (hash === '#my-learning') return 'records'
    if (hash === '#experiment') return 'experiment'
    if (hash === '#desk-shelf-title') return 'resources'
    return undefined
  }
  if (path === '/me' || /^\/learn\/(library|progress)(\/|$)/.test(path)) return 'records'
  if (['/learn/web-request', '/learn/db-connections', '/learn/engineer/concurrency'].includes(path)) return 'experiment'
  if (/^\/(cs|questions|map|glossary|concept|q|t|learn\/cases)(\/|$)/.test(path)) return 'questions'
  if (path.startsWith('/learn/')) return 'resources'
  return undefined
}

export function SiteHeader() {
  const path = usePathname()
  const [hash, setHash] = useState('')
  useEffect(() => {
    const update = () => setHash(location.hash)
    update()
    window.addEventListener('hashchange', update)
    window.addEventListener('popstate', update)
    return () => {
      window.removeEventListener('hashchange', update)
      window.removeEventListener('popstate', update)
    }
  }, [path])

  if (path === '/study-poc') return null
  const section = currentSection(path, hash)
  const desktopSection = path === '/' || !section ? undefined : section === 'records' ? 'practice' : 'explore'
  const csTools = /^\/(cs|questions|glossary|concept|q|t|me|privacy|terms)(\/|$)/.test(path)

  function skip(event: MouseEvent<HTMLAnchorElement>) {
    const main = document.querySelector<HTMLElement>('main')
    if (!main) return
    event.preventDefault()
    if (!main.hasAttribute('tabindex')) main.tabIndex = -1
    main.focus()
    main.scrollIntoView({ block: 'start' })
  }

  function focusHomeSearch(event: MouseEvent<HTMLAnchorElement>) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return
    const input = document.getElementById('ask-a-question')
    if (!(input instanceof HTMLTextAreaElement) || !input.getClientRects().length) return
    // A delayed hash change can restore focus to the draft after submission.
    event.preventDefault()
    input.focus()
  }

  const mainAnchor = path === '/learn/web-request' ? 'wr-main' : path === '/learn/db-connections' ? 'sp-activity' : 'main-content'
  return (
    <>
      <a className="ss-skip" href={`#${mainAnchor}`} onClick={skip}>본문으로 건너뛰기</a>
      <header className={path === '/' ? 'ss-header ss-growth-header' : 'ss-header'}>
        <div className="ss-header-inner">
          <a className="ss-brand" href="/" aria-label={navigation.home} aria-current={path === '/' && !hash ? 'page' : undefined}>
            <span className="ss-brand-mark" aria-hidden="true">✦</span>
            <span className="ss-full-brand">{navigation.brand}</span>
            {path === '/' && <span className="ss-growth-brand">
              <svg viewBox="0 0 40 40" width="35" height="35" aria-hidden="true">
                <path d="M18 1C20 13 23 16 35 19C23 21 20 25 18 39C16 25 12 21 1 19C12 16 16 13 18 1Z" fill="#7954e8" />
                <path d="M5 27C-5 40 43 12 36 8Q34 7 30 9" stroke="#6742df" fill="none" strokeWidth="2.3" strokeLinecap="round" />
                <circle r="2.6" cx="31" cy="31" fill="#ffb135" />
              </svg>
              별타래 <span>개발자를 위한 맞춤 학습</span>
            </span>}
          </a>
          <nav className="ss-nav ss-mobile-nav" aria-label={navigation.label}>
            {navigation.links.map(({ id, href, label }) => (
              <a key={id} href={href} aria-current={section === id ? (path === href ? 'page' : 'location') : undefined}>{label}</a>
            ))}
          </nav>
          <nav className="ss-desktop-nav" aria-label={navigation.label}>
            <a className="ss-explore" href={navigation.desktop.explore.href}
              aria-current={desktopSection === 'explore' ? 'location' : undefined}>{navigation.desktop.explore.label}</a>
            <details className="ss-disclosure">
              <summary aria-current={desktopSection === 'practice' ? 'location' : undefined}>{navigation.desktop.practice.label}</summary>
              <div className="ss-flyout">
                <ul className="ss-menu-links">{navigation.desktop.practice.links.map(link => (
                  <li key={link.href} data-secondary={('secondary' in link && link.secondary) || undefined}><a href={link.href}>{link.label}</a></li>
                ))}</ul>
              </div>
            </details>
          </nav>
          {path === '/' && <nav className="ss-growth-nav" aria-label={navigation.label}>
            <a href="/" aria-current={!hash ? 'page' : undefined}>홈</a>
            <a href="/orbit/private#stars">내 별자리</a>
            <details className="ss-disclosure">
              <summary><svg viewBox="0 0 20 20" width="19" height="19" aria-hidden="true" fill="none" stroke="currentColor">
                <path d="M10 5C8 3 4 3 2 4v11c3-1 6-1 8 1 2-2 5-2 8-1V4c-2-1-6-1-8 1zm0 0v11" />
              </svg>사용 가이드</summary>
              <div className="ss-flyout">
                <p>궁금한 점을 물어보고, 원하면 예제로 한 번 더 연습해 보세요. 담은 문답과 실험은 다시 열 수 있어요.</p>
                <ul className="ss-menu-links">
                  <li><a href="/#ask-a-question" onClick={focusHomeSearch}>질문하기</a></li>
                  <li><a href="/#questions">실험 둘러보기</a></li>
                  <li><a href="/learn/progress">복습·학습 기록</a></li>
                  <li><a href="/learn/library">내 서재</a></li>
                  <li><a href="/me#answer-records">내가 쓴 CS 답변</a></li>
                  <li><a href="/learn/progress#previous-records">이전 주소의 기록 찾기</a></li>
                </ul>
              </div>
            </details>
          </nav>}
          <div className="ss-tools">
            {csTools && <ContactMenu />}
            {csTools && <AuthMenu />}
            <a className="ss-search" href={path === '/' ? '#ask-a-question' : navigation.search.href} onClick={path === '/' ? focusHomeSearch : undefined} aria-label={navigation.search.label}><span aria-hidden="true" /></a>
            <ThemeToggle />
          </div>
        </div>
      </header>
    </>
  )
}
