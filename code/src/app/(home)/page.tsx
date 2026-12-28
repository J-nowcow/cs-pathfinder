import type { Metadata } from 'next'
import { SavedStarsProvider } from '@/components/home/SavedExperiments'
import { HomeStudio } from '@/components/home/HomeStudio'
import { LearningSeo } from '@/components/library/LearningSeo'
import { learningMetadata } from '@/lib/seo/learning'
import { SITE_DISPLAY_NAME } from '@/lib/site'
import './starskein-home.css'
import './growth-home.css'

const homeMetadata = learningMetadata('/')
export const metadata: Metadata = {
  ...homeMetadata,
  title: { absolute: SITE_DISPLAY_NAME },
  openGraph: { ...homeMetadata.openGraph, title: SITE_DISPLAY_NAME },
  twitter: { ...homeMetadata.twitter, title: SITE_DISPLAY_NAME },
}

const learningShelf = [
  { label: '지도', links: [
    { href: '/map', text: 'CS 질문 지도' },
  ] },
  { label: '질문', links: [
    { href: '/questions', text: 'CS 질문 찾기' },
    { href: '/glossary', text: 'CS 용어 사전' },
  ] },
  { label: '수업', links: [
    { href: '/orbit/learn/cache/intro', text: '같은 요청의 속도가 달라지는 이유' },
    { href: '/learn/db-connections', text: 'DB 연결·잠금·대기' },
    { href: '/learn/cases', text: '사례로 판단 연습' },
    { href: '/learn/resources', text: '공부 자료 전체 보기' },
  ] },
]

function ShelfIcon({ kind }: { kind: 'flow' | 'question' | 'map' }) {
  return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 20 20" fill="none"
    stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    {kind === 'flow' && <path d="M3 5h14m-3-3 3 3-3 3m3 7H3m3-3-3 3 3 3" />}
    {kind === 'question' && <path d="M7 7c0-3 6-3 6 0 0 2-3 2-3 4m0 3h.01M3 3h14v14H8l-5 2z" />}
    {kind === 'map' && <><circle cx="4" cy="13" r="2" /><circle cx="10" cy="5" r="2" /><circle cx="16" cy="13" r="2" /><path d="m5 11 4-4m2 0 4 4" /></>}
  </svg>
}

export default function HomePage() {
  return (
    <div className="sk-home">
      <script src="/home-request.js" />
      <script src="/home-bookmarks.js" />
      <LearningSeo path="/" />
      <main className="sk-main" id="main-content" tabIndex={-1}>
        <SavedStarsProvider showQuestionStars>
          <HomeStudio showRecords showHero shelf={
            <section className="sk-shelf" aria-labelledby="desk-shelf-title">
              <div className="sk-follow">
                <h2 id="desk-shelf-title">이어서 탐구하기</h2>
                <a href="/learn/web-request"><ShelfIcon kind="flow" />웹 요청의 흐름</a>
                <a href="/cs"><ShelfIcon kind="question" />오늘의 CS 질문</a>
                <a href="/orbit#map"><ShelfIcon kind="map" />세 실험의 개념 지도</a>
              </div>
              <details>
                <summary>다른 질문과 수업 찾기</summary>
                <ul className="sk-shelf-groups">
                  {learningShelf.map(group => (
                    <li key={group.label}>
                      <strong>{group.label}</strong>
                      <ul>{group.links.map(link => <li key={link.href}><a href={link.href}>{link.text}</a></li>)}</ul>
                    </li>
                  ))}
                </ul>
              </details>
            </section>
          } />
        </SavedStarsProvider>
      </main>
      <footer className="sk-footer">
        <div>
          <strong>{SITE_DISPLAY_NAME}</strong>
          <nav aria-label="하단 메뉴">
            <a href="/privacy">개인정보처리방침</a>
            <a href="/terms">이용약관</a>
            <a href="/rss.xml">오늘의 질문 구독</a>
            <a href="https://github.com/J-nowcow/cs-pathfinder/issues">도움말·문의</a>
            <a href="https://github.com/J-nowcow/cs-pathfinder">GitHub 저장소</a>
          </nav>
        </div>
      </footer>
    </div>
  )
}
