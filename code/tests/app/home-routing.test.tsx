// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest'
import { renderToString } from 'react-dom/server'
import Home, { metadata } from '@/app/(home)/page'
import config from '../../next.config'
import { learningPages, learningJsonLd, learningMetadata } from '@/lib/seo/learning'
vi.mock('next/navigation', () => ({ usePathname: () => '/' }))
vi.mock('@/lib/db/client', () => ({ getDb: () => { throw new Error('Root must not open a database') } }))
vi.mock('@/lib/db/bootstrap', () => ({ ensureSeeded: () => { throw new Error('Root must not seed') } }))

it('renders the integrated root home without the legacy CS shell or database preparation', () => {
  const html = renderToString(<Home />)
  expect(html).toContain('별타래 · StarSkein')
  expect(html).toContain('href="/learn/library"')
  expect(html).toContain('href="/cs"')
  expect(html).toContain('요청 보내기')
  expect(html).toContain('href="/orbit#map">세 실험의 개념 지도</a>')
  expect(html).toContain('href="/orbit">실험실에서 질문 더 보기 →</a>')
  expect(html).toContain('CS 질문 지도')
  expect(html).toContain('href="/orbit/private#stars"')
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
