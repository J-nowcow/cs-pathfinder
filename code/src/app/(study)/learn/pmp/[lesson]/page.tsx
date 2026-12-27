import { LessonSectionHeading } from '@/components/library/LessonSectionHeading'
import { pmpQuestions } from '@/lib/pmp/questions'
import { learningMetadata } from '@/lib/seo/learning'
import { LearningSeo } from '@/components/library/LearningSeo'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ConceptSteps } from '@/components/library/ConceptSteps'
import { LibraryShell } from '@/components/library/LibraryShell'
import { PmpConceptFigure } from '@/components/pmp/PmpConceptFigure'
import { PmpPractice } from '@/components/pmp/PmpPractice'
import { PmpScheduleLab } from '@/components/pmp/PmpScheduleLab'
import { PmpFloatLab } from '@/components/pmp/PmpFloatLab'
import { PmpEvmLab } from '@/components/pmp/PmpEvmLab'
import { PmpRiskLab } from '@/components/pmp/PmpRiskLab'
import {
  pmpCourse as c,
  lessonById,
  pmpOrder,
  pmpLessonHref,
  nativePmpHtml,
} from '@/lib/pmp/course'
export function generateStaticParams() {
  return c.nodes.map((n) => ({ lesson: n.id }))
}
export async function generateMetadata({
  params,
}: {
  params: Promise<{ lesson: string }>
}) {
  const { lesson } = await params
  return learningMetadata('/learn/pmp/' + lesson)
}
export default async function PmpLesson({
  params,
}: {
  params: Promise<{ lesson: string }>
}) {
  const { lesson } = await params,
    n = lessonById.get(lesson)
  if (!n) notFound()
  const t = c.tracks.find((x) => x.id === n.track)!,
    at = pmpOrder.indexOf(n.id),
    sources = c.sources.filter((s) => n.sources.includes(s.id))
  return (
    <LibraryShell
      reading
      eyebrow={'PMP · ' + t.title}
      title={n.title}
      description={n.q}
    >
      <LearningSeo path={'/learn/pmp/' + n.id} />
      <article className="pmp-lesson">
        <aside className="lesson-takeaway" aria-label="이번 수업의 핵심">
          <span className="lesson-eyebrow">이번 수업의 핵심</span>
          <p className="pmp-answer-lead">{n.answer}</p>
        </aside>
        <PmpConceptFigure lesson={n.id} />
        <section className="lesson-explanation">
          <LessonSectionHeading id="lesson-concepts">핵심 개념</LessonSectionHeading>
          <div className="pmp-body">
            {n.body.map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </div>
        </section>
        {!!n.steps.length && (
          <section>
            <LessonSectionHeading id="lesson-steps">적용 절차</LessonSectionHeading>
            <ConceptSteps steps={n.steps} />
          </section>
        )}
        {'table' in n && n.table?.length ? (
          <section>
            <LessonSectionHeading id="lesson-comparison">핵심 개념 비교</LessonSectionHeading>
            <div className="pmp-table-scroll">
              <table>
                <thead>
                  <tr>
                    {['개념', '설명', '확인할 점'].map((x) => (
                      <th scope="col" key={x}>
                        {x}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {n.table.map((row, i) => (
                    <tr key={i}>
                      {row.map((v, j) =>
                        j === 0 ? (
                          <th key={j} scope="row">
                            {v}
                          </th>
                        ) : (
                          <td key={j}>{v}</td>
                        ),
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ) : null}
        {'worked' in n && n.worked?.length ? (
          <section>
            <LessonSectionHeading id="lesson-examples">적용 예제</LessonSectionHeading>
            {n.worked.map((s, i) => (
              <p key={i}>{s}</p>
            ))}
          </section>
        ) : null}
        {'trap' in n && n.trap ? (
          <aside className="story-margin-note">
            <strong>혼동하기 쉬운 부분</strong>
            <p>{n.trap}</p>
          </aside>
        ) : null}
        {'supplement' in n && n.supplement ? (
          <div
            className="pmp-supplement"
            id="lesson-case"
            dangerouslySetInnerHTML={{ __html: nativePmpHtml(n.supplement) }}
          />
        ) : null}
        {'lab' in n && n.lab === 'float' ? (
          <PmpFloatLab
            config={c.floatLab}
            source={c.sources.find((s) => s.id === 'cpm')!}
          />
        ) : null}
        {n.id === 'n19' ? <PmpScheduleLab /> : null}
        {n.id === 'n35' ? <PmpEvmLab /> : null}
        {n.id === 'n27' ? <PmpRiskLab /> : null}
        <PmpPractice key={n.id} question={pmpQuestions.get(n.id)!} visit />
        <section>
          <LessonSectionHeading id="lesson-terms">관련 용어</LessonSectionHeading>
          <dl className="pmp-terms-inline">
            {n.terms.map((term) => {
              const found = c.glossary.find(
                (g) => g.en === term || g.ko === term,
              )
              return (
                <div key={term}>
                  <dt>{term}</dt>
                  <dd>
                    {found?.body ?? '전체 용어집에서 관련 표현을 찾아보세요.'}
                  </dd>
                </div>
              )
            })}
          </dl>
          <Link href="/learn/pmp/terms">전체 용어집 →</Link>
        </section>
        <section>
          <LessonSectionHeading id="lesson-sources">참고한 자료</LessonSectionHeading>
          {sources.map((s) => (
            <div key={s.id} className="pmp-source">
              <a href={s.url} target="_blank" rel="noopener noreferrer">
                {s.title} ↗
              </a>
              <p className="study-meta">{s.note}</p>
            </div>
          ))}
        </section>
        <section>
          <LessonSectionHeading id="lesson-related">함께 읽을 수업</LessonSectionHeading>
          <div className="pmp-related">
            {n.links
              .filter((id) => lessonById.has(id))
              .map((id) => (
                <Link key={id} href={pmpLessonHref(id)}>
                  {lessonById.get(id)!.title} →
                </Link>
              ))}
          </div>
        </section>
      </article>
      <nav className="pmp-lesson-nav" aria-label="PMP 수업 순서">
        {at > 0 ? (
          <Link href={pmpLessonHref(pmpOrder[at - 1])}>
            ← {lessonById.get(pmpOrder[at - 1])!.title}
          </Link>
        ) : (
          <span />
        )}
        <Link href="/learn/pmp">목차</Link>
        {at < pmpOrder.length - 1 ? (
          <Link href={pmpLessonHref(pmpOrder[at + 1])}>
            {lessonById.get(pmpOrder[at + 1])!.title} →
          </Link>
        ) : (
          <span />
        )}
      </nav>
    </LibraryShell>
  )
}
