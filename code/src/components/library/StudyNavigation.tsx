'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { DeskDisclosure } from './DeskDisclosure'

export const studyNavigationGroups = [
  { label: '사례 연습', links: [
    { href: '/learn/cases', label: '사례로 판단 연습' },
  ] },
  { label: 'PM 이론', links: [
    { href: '/learn/pmp', label: '프로젝트·제품 관리' },
    { href: '/learn/jira', label: 'Jira 연습' },
    { href: '/learn/pmp/terms', label: 'PMP 용어 사전' },
    { href: '/learn/pmp/search', label: 'PMP 수업 검색' },
  ] },
  { label: 'CS 이론', links: [
    { href: '/learn/web-request', label: '웹 요청에서 DB 조회까지' },
    { href: '/learn/db-connections', label: 'DB 연결·잠금·대기' },
    { href: '/questions', label: 'CS 질문·해설' },
    { href: '/map', label: 'CS 질문 지도' },
    { href: '/glossary', label: 'CS 용어 사전' },
    { href: '/cs', label: '오늘의 CS 질문' },
    { href: '/me', label: 'CS 학습 기록' },
  ] },
  { label: '자격증 대비', links: [
    { href: '/learn/engineer', label: '정보관리기술사' },
    { href: '/learn/engineer#questions', label: '기술사 기출 찾아보기' },
    { href: '/learn/certificate', label: '정보처리기사 이론' },
  ] },
]


export function StudyNavigation() {
  const pathname = usePathname()
  return (
    <DeskDisclosure className="desk-course-menu" label="과정 메뉴">
      <nav className="desk-course-panel" aria-label="공부 과정">
        {studyNavigationGroups.map(group => (
          <section key={group.label}>
            <h2>{group.label}</h2>
            {group.links.map(link => (
              <Link key={link.href} href={link.href} prefetch={false} aria-current={pathname === link.href ? 'page' : undefined} onClick={event => {
                const menu = event.currentTarget.closest('details')
                if (menu) menu.open = false
              }}>
                {link.label}
              </Link>
            ))}
          </section>
        ))}
      </nav>
    </DeskDisclosure>
  )
}
