import type { Metadata } from 'next'
import { CacheWorkbench } from '@/components/home/CacheWorkbench'
import { LearningSeo } from '@/components/library/LearningSeo'
import { learningMetadata } from '@/lib/seo/learning'
import { PREVIOUS_SITE_ORIGIN, SITE_DISPLAY_NAME } from '@/lib/site'
import './starskein-home.css'

const homeMetadata = learningMetadata('/')
export const metadata: Metadata = {
  ...homeMetadata,
  title: { absolute: SITE_DISPLAY_NAME },
  openGraph: { ...homeMetadata.openGraph, title: SITE_DISPLAY_NAME },
  twitter: { ...homeMetadata.twitter, title: SITE_DISPLAY_NAME },
}

const experiments = [
  {
    mark: '›_', color: 'green', title: '문서를 고쳤는데 AI는 왜 옛날 답을 할까?',
    label: 'AI가 참고하는 자료 · RAG', href: '/orbit/learn/rag/update',
  },
  {
    mark: '⑂', color: 'lilac', title: '내 브랜치에 올린 커밋이 main도 바꿀까?',
    label: '커밋을 가리키는 이름 · Git', href: '/orbit/learn/git/main',
  },
  {
    mark: '↻', color: 'blue', title: '같은 요청인데 두 번째는 왜 빠를까?',
    label: '응답을 다시 쓰는 방법 · 캐시', href: '/orbit/learn/cache/intro',
  },
]

export default function HomePage() {
  return (
    <div className="sk-home">
      <LearningSeo path="/" />
      <a className="sk-skip" href="#main-content">본문으로 건너뛰기</a>
      <header className="sk-header">
        <div>
          <a className="sk-brand" href="/" aria-current="page"><span aria-hidden="true">✦</span> {SITE_DISPLAY_NAME}</a>
          <nav aria-label="주 메뉴">
            <a href="#experiment">실험</a>
            <a href="#questions">질문·연습</a>
            <a href="#my-learning">내 기록</a>
            <a href="#desk-shelf-title">자료</a>
          </nav>
        </div>
      </header>
      <main className="sk-main" id="main-content" tabIndex={-1}>
        <CacheWorkbench />
        <section className="sk-section" id="questions" aria-labelledby="sk-questions">
          <div className="sk-section-head">
            <h2 id="sk-questions">다른 질문도 직접 풀어보기</h2>
            <a href="/orbit">실험실에서 질문 6개 찾기 →</a>
          </div>
          <ul className="sk-experiments">
            {experiments.map(({ mark, color, title, label, href }) => (
              <li key={href}>
                <a href={href}>
                  <span className={`sk-symbol ${color}`} aria-hidden="true">{mark}</span>
                  <span><strong>{title}</strong><small>{label}</small></span>
                  <span aria-hidden="true">→</span>
                </a>
              </li>
            ))}
          </ul>
          <div className="sk-directory">
            <section>
              <h3>읽고 연결하기</h3>
              <ul>
                <li><a href="/orbit#map">실험 개념 지도</a><p>세 실험에서 주제별로 이어 읽을 질문을 찾아요.</p></li>
                <li><a href="/map">CS 질문 지도</a><p>개념에 연결된 면접 질문과 꼬리질문을 살펴봐요.</p></li>
                <li><a href="/questions">CS 질문 찾기</a><p>전체 질문과 트랙에서 공부할 주제를 찾아요.</p></li>
                <li><a href="/glossary">CS 용어 사전</a><p>해설에서 만난 낯선 용어를 찾아요.</p></li>
              </ul>
            </section>
            <section>
              <h3>직접 설명하고 연습하기</h3>
              <ul>
                <li><a href="/cs">오늘의 CS 질문</a><p>오늘의 질문을 풀고 해설과 꼬리질문을 읽어요.</p></li>
                <li><a href="/learn/cases">사례로 판단 연습</a><p>같은 장애를 개발자와 PM의 관점에서 읽고 판단해 봐요.</p></li>
                <li><a href="/learn/web-request">웹 요청에서 DB 조회까지</a><p>웹 요청이 DB를 거쳐 돌아오는 흐름을 살펴봐요.</p></li>
                <li><a href="/learn/db-connections">DB 연결·잠금·대기</a><p>연결 풀 크기와 수정할 행을 바꿔 어디서 기다리는지 확인해요.</p></li>
              </ul>
            </section>
          </div>
        </section>
        <section className="sk-section sk-records" id="my-learning" aria-labelledby="sk-records">
          <div className="sk-section-head"><h2 id="sk-records">저장한 곳부터 이어가기</h2></div>
          <div className="sk-directory">
            <section>
              <h3><a href="/orbit/private#stars">내 별자리 →</a></h3>
              <p>실험에서 담은 조건을 다시 열어요. 같은 브라우저에서도 새 주소와 이전 주소의 별은 따로 보관돼요.</p>
              <a className="sk-old-link" href={`${PREVIOUS_SITE_ORIGIN}/orbit/private#stars`} rel="noreferrer">이전 주소에 저장한 별 열기 →</a>
            </section>
            <section>
              <h3><a href="/learn/library">내 서재 →</a></h3>
              <p>읽던 자료와 작성 중인 답안을 이어 봐요. 계정 저장을 쓰던 분은 이전 주소에서 이어갈 수 있어요.</p>
              <a className="sk-old-link" href={`${PREVIOUS_SITE_ORIGIN}/learn/library`} rel="noreferrer">이전 주소의 서재 열기 →</a>
            </section>
            <section>
              <h3><a href="/learn/progress">복습·기록 →</a></h3>
              <p>공부한 자료와 연습 답안을 복습하거나 백업해요.</p>
            </section>
            <section>
              <h3><a href="/me">CS 학습 기록 →</a></h3>
              <p>읽은 CS 질문과 연습 기록을 봐요.</p>
              <a className="sk-old-link" href={`${PREVIOUS_SITE_ORIGIN}/me`} rel="noreferrer">기존 계정과 기록 열기 →</a>
            </section>
          </div>
        </section>
        <section className="sk-section sk-resources" aria-labelledby="desk-shelf-title">
          <h2 id="desk-shelf-title">더 찾아볼 자료</h2>
          <p>프로젝트·제품 관리, Jira, 정보관리기술사와 정보처리기사 자료를 한곳에서 찾아요.</p>
          <a href="/learn/resources">공부 자료 전체 보기 →</a>
        </section>
      </main>
      <footer className="sk-footer">
        <div>
          <strong>{SITE_DISPLAY_NAME}</strong>
          <nav aria-label="하단 메뉴">
            <a href="/privacy">개인정보처리방침</a>
            <a href="/terms">이용약관</a>
            <a href="/rss.xml">오늘의 질문 구독</a>
            <a href="https://github.com/J-nowcow/cs-pathfinder/issues">도움말·문의</a>
          </nav>
        </div>
      </footer>
    </div>
  )
}
