import Link from 'next/link'
import { LibraryShell } from '@/components/library/LibraryShell'
import { LearningSeo } from '@/components/library/LearningSeo'
import { pmpCourse, pmpLessonHref } from '@/lib/pmp/course'
import { learningMetadata } from '@/lib/seo/learning'

export const metadata = learningMetadata('/learn/pmp/sources')

const domains = { P: '사람 (People)', R: '프로세스 (Process)', B: '비즈니스 환경 (Business Environment)' }
const byTask = new Map(pmpCourse.nodes.filter((lesson) => lesson.task).map((lesson) => [lesson.task, lesson]))
const official = new Set(['exam', 'eco', 'pmbok8'])

export default function PmpSources() {
  return (
    <LibraryShell eyebrow="PMP · 참고 자료" title="PMP 출처와 시험 범위"
      description="시험 범위의 공식 안내와 수업을 만들 때 참고한 자료를 모았습니다.">
      <LearningSeo path="/learn/pmp/sources" />
      <p><Link href="/learn/pmp">PMP 학습 목차로 돌아가기 →</Link></p>
      <section className="pmp-source-list" aria-labelledby="pmp-official">
        <h2 id="pmp-official">시험과 표준의 공식 안내</h2>
        <p>시험 일정과 신청 조건은 응시 전에 PMI 안내에서 확인하세요.</p>
        <ul>{pmpCourse.sources.filter((source) => official.has(source.id)).map((source) => (
          <li key={source.id}><a href={source.url}>{source.title} ↗</a></li>
        ))}</ul>
      </section>
      <section className="pmp-source-list" aria-labelledby="pmp-task-links">
        <h2 id="pmp-task-links">시험 항목에서 수업 찾기</h2>
        <p>2026년 7월 시험 범위를 바탕으로 만든 학습용 색인입니다. 항목의 세부 내용은 PMI의 시험 범위 문서에서 확인할 수 있어요.</p>
        {Object.entries(pmpCourse.tasks).map(([prefix, tasks]) => (
          <details key={prefix} className="pmp-chapter">
            <summary>{domains[prefix as keyof typeof domains]}</summary>
            <ul>{tasks.map((name, index) => {
              const id = prefix + (index + 1)
              const lesson = byTask.get(id)
              if (!lesson) return null
              return <li key={id}><Link href={pmpLessonHref(lesson.id)}>{id} {name} · {lesson.title} →</Link></li>
            })}</ul>
          </details>
        ))}
      </section>
      <section className="pmp-source-list" aria-labelledby="pmp-reading-sources">
        <h2 id="pmp-reading-sources">수업 참고 자료</h2>
        <p>{pmpCourse.asof} 수업에 기록된 출처입니다. 발행 시점과 열람 조건은 자료마다 다릅니다.</p>
        <ul>{pmpCourse.sources.filter((source) => !official.has(source.id)).map((source) => (
          <li key={source.id}><a href={source.url}>{source.title} ↗</a><p>{source.note}</p></li>
        ))}</ul>
      </section>
    </LibraryShell>
  )
}
