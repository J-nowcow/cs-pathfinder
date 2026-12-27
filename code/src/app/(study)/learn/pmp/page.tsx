import { learningMetadata } from '@/lib/seo/learning'
import { LearningSeo } from '@/components/library/LearningSeo'
import Link from 'next/link'
import { PmpCourseMap } from '@/components/pmp/PmpCourseMap'
import { PmpBackup } from '@/components/pmp/PmpBackup'
import { PmpSearchForm } from '@/components/pmp/PmpSearchForm'
import { PmpLegacyBookmark } from '@/components/pmp/PmpLegacyBookmark'
import { pmpTermAnchor } from '@/lib/pmp/routes'
import { StudyDesk } from '@/components/library/StudyDesk'
import { pmpCourse as c, lessonById, pmpLessonHref, pmpOrder } from '@/lib/pmp/course'
export const metadata = learningMetadata('/learn/pmp')
const legacyRoutes = Object.fromEntries([
  ...c.nodes.flatMap((lesson) => {
    const href = pmpLessonHref(lesson.id)
    return [
      ['lesson/' + lesson.id, href],
      ['lesson/' + lesson.id + '/case', 'supplement' in lesson && lesson.supplement ? href + '#lesson-case' : href],
    ]
  }),
  ...c.tracks.map((chapter) => ['path/' + chapter.id, '/learn/pmp#' + chapter.id]),
  ...c.cases.map((entry) => ['case/' + entry.id, '/learn/pmp/case/' + entry.id]),
  ...c.glossary.flatMap((term) => [term.en, term.ko].map((name) =>
    ['glossary/' + name, '/learn/pmp/terms#' + encodeURIComponent(pmpTermAnchor(term.en))],
  )),
  ['sources', '/learn/pmp/sources'],
  ['map', '/learn/pmp#pmp-map-heading'],
  ['path', '/learn/pmp#pmp-chapters'],
  ['glossary', '/learn/pmp/terms'],
  ['record', '/learn/progress#desk-review-heading'],
  ['lab', '/learn/pmp/n35#evm-lab'],
  ['lab/evm', '/learn/pmp/n35#evm-lab'],
  ['lab/schedule', '/learn/pmp/n19#schedule-lab'],
  ['lab/float', '/learn/pmp/n44#float-lab'],
  ['lab/risk', '/learn/pmp/n27#risk-lab'],
  ['lab/cases', '/learn/pmp#pmp-cases'],
  ['scope', '/learn/pmp#pmp-scope'],
  ['scope/cases', '/learn/pmp#pmp-deep-cases'],
])
export default function PmpHome() {
  return (
    <StudyDesk section="pmp" document>
      <LearningSeo path="/learn/pmp" />
      <PmpLegacyBookmark routes={legacyRoutes} />
      <header className="desk-document-heading">
        <p className="study-meta">PMP · 개념과 실무</p>
        <h1>프로젝트 관리·PMP 학습 목차</h1>
        <p>
          목적을 정하고 계획을 세우는 순간부터, 팀과 함께 실행하고 결과를
          확인하는 과정까지 읽습니다.
        </p>
      </header>
      <PmpCourseMap />
      <div className="pmp-home-links">
        <Link href="/learn/pmp/n01">첫 수업 읽기 →</Link>
        <Link href="/learn/pmp/terms">용어 찾아보기 →</Link>
        <Link href="/learn/pmp/n19#schedule-lab">일정 단축 실습 →</Link>
        <Link href="/learn/pmp/sources">출처와 시험 범위 →</Link>
        <Link href="/learn/pmp/n44#float-lab">여유시간 실습 →</Link>
        <Link href="/learn/pmp/n35#evm-lab">성과가치 실습 →</Link>
        <Link href="/learn/pmp/n27#risk-lab">기대손실 실습 →</Link>
      </div>
      <PmpSearchForm />
      <div className="pmp-chapter-list" id="pmp-chapters">
        {c.tracks.map((t, i) => (
          <details key={t.id} id={t.id} className="pmp-chapter" open>
            <summary>
              <span className="study-meta block">
                {String(i + 1).padStart(2, '0')} / {t.sub}
              </span>
              <h2>{t.title}</h2>
              <span className="chapter-toggle" aria-hidden="true">
                <span className="chapter-collapse">접기</span>
                <span className="chapter-expand">펼치기</span>
                <svg
                  viewBox="0 0 16 16"
                  width="16"
                  height="16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                >
                  <path d="m4 6 4 4 4-4" />
                </svg>
              </span>
            </summary>
            <ol>
              {t.order.map((id) => (
                <li key={id}>
                  <Link href={pmpLessonHref(id)}>
                    {lessonById.get(id)?.title}
                    <span aria-hidden="true">→</span>
                  </Link>
                </li>
              ))}
            </ol>
          </details>
        ))}
      </div>
      <section className="pmp-cases" id="pmp-deep-cases">
        <h2>수업별 심화 사례</h2>
        <p>수업에서 배운 개념을 각각의 상황에 적용해 보세요. <a href="#pmp-cases">프로젝트 전체를 다루는 종합 사례 ↓</a></p>
        {pmpOrder.map((id) => {
          const lesson = lessonById.get(id)
          if (!lesson || !('supplement' in lesson) || !lesson.supplement) return null
          return <Link key={id} href={pmpLessonHref(id) + '#lesson-case'}>
            {'supplementTitle' in lesson ? lesson.supplementTitle : lesson.title} →
          </Link>
        })}
      </section>
      <section className="pmp-cases" id="pmp-cases">
        <h2>프로젝트 관리 종합 사례</h2>
        <p>여러 개념을 하나의 가상 프로젝트에 적용해 보세요.</p>
        {c.cases.map((x) => (
          <Link key={x.id} href={'/learn/pmp/case/' + x.id}>
            {x.title} →
          </Link>
        ))}
      </section>
      <PmpBackup />
      <details className="pmp-original" id="pmp-scope">
        <summary>자료 범위와 실습 안내</summary>
        <p>
          {c.asof} 확인본 · {c.nodes.length}수업. PMI 공식 교재나 합격·공인
          교육시간을 보장하는 과정은 아닙니다. 본문·비교표·심화 사례·상황
          문제·메모·복습·전체 기록 백업은 서재 안에서 이용합니다. 여유시간
          실습은 44번, 성과가치 실습은 35번, 기대손실 실습은 27번 수업에서
          이용할 수 있습니다. 19번 수업에서는 작업 기간을 바꿔 완료일을 비교합니다.
        </p>
      </details>
    </StudyDesk>
  )
}
