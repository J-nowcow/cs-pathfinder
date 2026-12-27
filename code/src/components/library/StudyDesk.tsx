import Link from 'next/link'
import { StudyNavigation } from './StudyNavigation'
import { TypographyPreferences } from './TypographyPreferences'
import { ReadingPreferences } from './ReadingPreferences'
import { DeskAppearance } from './DeskAppearance'
import { DeskDisclosure } from './DeskDisclosure'

export function StudyDesk({
  children,
  section = 'progress',
  document = false,
  reading = false,
}: {
  children: React.ReactNode
  section?: 'resources' | 'library' | 'progress' | 'engineer' | 'jira' | 'pmp' | 'certificate' | 'cases'
  document?: boolean
  reading?: boolean
}) {
  const name = {
    resources: '공부 자료',
    cases: '사례로 판단 연습',
    library: '내 서재',
    progress: '복습·기록',
    engineer: '정보관리기술사',
    jira: 'Jira 연습',
    pmp: '프로젝트·제품 관리',
    certificate: '정보처리기사 이론',
  }[section]
  return (
    <div
      className={'study-library study-desk' + (reading ? ' desk-reading' : '') + (section === 'resources' ? ' desk-home' : '')}
      data-typography="presentation"
    >

      <div className="desk-layout">
        <main className="desk-main" id="main-content">
          <div className="desk-pagebar">
            <div>
              {section !== 'resources' && <a className="desk-back" href={section === 'library' || section === 'progress' ? '/#my-learning' : '/learn/resources'}>
                {section === 'library' || section === 'progress' ? '← 내 기록' : '← 공부 자료'}
              </a>}
              {document ? <span className="desk-page-label">{name}</span> : <h1 id={section === 'resources' ? 'desk-shelf-title' : undefined}>{name}</h1>}
            </div>
            <div className="desk-tools">
              {section !== 'library' && section !== 'progress' && <StudyNavigation />}
              <DeskDisclosure className="desk-type-menu" label="읽기 설정">
                <div>
                  <TypographyPreferences />
                  <ReadingPreferences />
                  <DeskAppearance />
                </div>
              </DeskDisclosure>
            </div>
          </div>
          {(section === 'library' || section === 'progress') && <nav className="desk-record-links" aria-label="기록 영역">
            <a href="/orbit/private#stars">내 별자리</a>
            <Link href="/learn/library" aria-current={section === 'library' ? 'page' : undefined}>내 서재</Link>
            <Link href="/learn/progress" aria-current={section === 'progress' ? 'page' : undefined}>복습·기록</Link>
            <Link href="/me" prefetch={false}>CS 학습 기록</Link>
          </nav>}
          <div className="study-content desk-content">{children}</div>
          <footer className="desk-footer">
            <div className="flex gap-5">
              <Link href="/privacy">개인정보처리방침</Link>
              <Link href="/terms">이용약관</Link>
            </div>
          </footer>
        </main>
      </div>
    </div>
  )
}
