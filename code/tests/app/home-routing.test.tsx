// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest'
import { renderToString } from 'react-dom/server'
import Home, { metadata } from '@/app/(home)/page'
import { SiteHeader } from '@/components/SiteHeader'
import config from '../../next.config'
import { learningPages, learningJsonLd, learningMetadata } from '@/lib/seo/learning'
vi.mock('next/navigation', () => ({ usePathname: () => '/' }))
vi.mock('@/lib/db/client', () => ({ getDb: () => { throw new Error('Root must not open a database') } }))
vi.mock('@/lib/db/bootstrap', () => ({ ensureSeeded: () => { throw new Error('Root must not seed') } }))

it('renders the integrated root home without the legacy CS shell or database preparation', () => {
  const html = renderToString(<><SiteHeader /><Home /></>)
  expect(html).toContain('별타래 · StarSkein')
  expect(html).toContain('href="/learn/library"')
  expect(html).toContain('href="/cs"')
  expect(html).not.toContain('요청 보내기')
  const page = new DOMParser().parseFromString(html, 'text/html')
  expect(page.querySelector('.sk-growth-banner h1')?.textContent).toBe('궁금해서 물어본 것들이, 어느새 내 실력이 되는 곳')
  expect(page.querySelector('.sk-growth-banner form textarea')?.id).toBe('ask-a-question')
  expect(page.querySelector('.ss-growth-nav a[href="/orbit/private#stars"]')?.textContent).toBe('내 별자리')
  expect(page.querySelector('.sk-growth-grid')).toBeNull()
  expect(page.querySelector('a[href="/orbit#map"]')?.textContent).toBe('세 실험의 개념 지도')
  expect(page.querySelector('#questions a[href="/orbit#topics"]')?.textContent).toContain('모든 주제 보기')
  expect([...page.querySelectorAll('.sk-choice')].map(link => link.getAttribute('href')))
    .toEqual(['#experiment-rag', '#experiment-cache', '#experiment-git'])
  expect(page.querySelector('a[href="/map"]')?.textContent).toBe('CS 질문 지도')
  expect(page.querySelector('#my-learning .sk-records')?.children).toHaveLength(0)
  expect(page.querySelector('header .ss-disclosure a[href="/orbit/private#stars"]')?.textContent).toBe('내 별자리')
  expect(html).not.toContain('https://cs-pathfinder.vercel.app/orbit/private#stars')
  expect(html).toContain('href="/learn/resources"')
  expect(html).not.toContain('PM 이론 · CS 이론 · 자격증 대비')
  expect(html).not.toContain('오늘 질문부터')
  expect(new URL(metadata.alternates!.canonical as string).pathname).toBe('/')
  expect(new URL(learningMetadata('/cs').alternates!.canonical as string).pathname).toBe('/cs')
})
it('retains an exact permanent alias without capturing lessons or private records', async () => {
  const redirects = await config.redirects!()
  expect(redirects).toContainEqual({ source: '/learn', destination: '/', permanent: true })
  expect(redirects.some(r => r.source === '/learn/:path*')).toBe(false)
  expect(learningPages.some(p => p.path === '/learn')).toBe(false)
  expect(learningPages.some(p => p.path === '/cs')).toBe(true)
  const graph = learningJsonLd('/')!['@graph']
  expect(graph.some(node => node['@type'] === 'WebSite')).toBe(true)
})
