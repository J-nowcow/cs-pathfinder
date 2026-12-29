'use client'

import Link from 'next/link'
import { categoryAnchor } from '@/lib/tree/categories'

export type QuestionGroup = { category: string; items: { id: string; question: string }[] }

export function QuestionGroups({ groups }: { groups: QuestionGroup[] }) {
  return (<>
      {groups.map((g) => (
        /* 머리글과 붙박이 목차 높이만큼 내려야 누른 분야 제목이 그 뒤에 숨지 않는다. */
        <section key={g.category} id={categoryAnchor(g.category)} className="mt-12 scroll-mt-32">
          <h2 className="mb-4 flex items-baseline gap-2 border-b border-line pb-2">
            <span className="text-[17px] font-bold tracking-[-0.01em]">{g.category}</span>
            <span className="text-[13px] text-faint">{g.items.length}개</span>
          </h2>

          {/*
            목차에는 제목만 넣는다.
            카드로 그리면 발췌까지 실려 한 줄이 300px가 되고, 마흔여덟 개면
            폰에서 열여섯 화면이 넘는다. 접어봐야 카테고리당 하나씩만 접혀서
            줄지도 않는다. 여기서 하는 일은 훑기지 읽기가 아니다.

            넓은 화면에서는 두 열로 배치한다. 재보니 데스크톱에서 본문이 768px인데
            한 줄에 28자만 들어가 좌우 672px가 놀고 있었다. 폰에서는 한 열을 유지한다 —
            350px를 반으로 가르면 열두 자라 제목이 세 줄로 접혀 오히려 길어진다.
          */}
          <ul className="border-t border-line sm:grid sm:grid-cols-2 sm:gap-x-8">
            {g.items.map((r) => (
              <li key={r.id} className="border-b border-line last:border-b-0 sm:[&:nth-last-child(2):nth-child(odd)]:border-b-0">
                <Link
                  href={`/q/${r.id}`}
                  className="group flex items-center gap-3 rounded-md py-3 transition-colors hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  <span className="flex-1 text-[15px] leading-[1.6]">{r.question}</span>
                  <span
                    aria-hidden
                    className="text-faint transition-transform group-hover:translate-x-0.5 group-hover:text-accent"
                  >
                    →
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
  </>)
}
