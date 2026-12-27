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
  const csTools = /^\/(cs|questions|glossary|concept|q|t|me|privacy|terms)(\/|$)/.test(path)

  function skip(event: MouseEvent<HTMLAnchorElement>) {
    const main = document.querySelector<HTMLElement>('main')
    if (!main) return
    event.preventDefault()
    if (!main.hasAttribute('tabindex')) main.tabIndex = -1
    main.focus()
    main.scrollIntoView({ block: 'start' })
  }

  const mainAnchor = path === '/learn/web-request' ? 'wr-main' : path === '/learn/db-connections' ? 'sp-activity' : 'main-content'
  return (
    <>
      <a className="ss-skip" href={`#${mainAnchor}`} onClick={skip}>본문으로 건너뛰기</a>
      <header className="ss-header">
        <div className="ss-header-inner">
          <a className="ss-brand" href="/" aria-label={navigation.home} aria-current={path === '/' && !section ? 'page' : undefined}>
            <span className="ss-brand-mark" aria-hidden="true">✦</span>
            {navigation.brand}
          </a>
          <nav className="ss-nav" aria-label={navigation.label}>
            {navigation.links.map(({ id, href, label }) => (
              <a key={id} href={href} aria-current={section === id ? (path === href ? 'page' : 'location') : undefined}>{label}</a>
            ))}
          </nav>
          <div className="ss-tools">
            {csTools && <ContactMenu />}
            <ThemeToggle />
            {csTools && <AuthMenu />}
          </div>
        </div>
      </header>
    </>
  )
}
