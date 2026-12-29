import { notFound, permanentRedirect } from 'next/navigation'
import type { Metadata } from 'next'
import { loadPublicNodeForRender } from '@/lib/server/public-render-reads'
import { socialMeta } from '@/lib/site'
import { questionArticleJsonLd, serializeJsonLd } from '@/lib/seo/jsonld'
import { siteUrl } from '@/lib/site'
import { headers } from 'next/headers'
import { getQuota } from '@/lib/quota'
import { quotaKeyFromHeaders, anonDailyLimit } from '@/lib/quota/key'
import { relatedForDisplay } from '@/lib/expand/nodes'
import { publicContentEnabled } from '@/lib/public-content/store'
import { getPublicContent } from '@/lib/public-content/read'
import { publicNodeIndex } from '@/lib/public-content/derived'
import { ReadingView, type ReadingNode } from '@/components/ReadingView'

export const dynamic = 'force-dynamic'

/**
 * 읽기 뷰.
 *
 * 설계 §7은 이 자리의 URL을 occurrence ID로 잡았다. 계획 2는 익명 전용이라
 * 서버에 occurrence가 없어 노드 ID를 쓴다. 경로 문맥은 클라이언트가 얹는다.
 * 인증이 붙는 계획 3에서 /j/[occurrenceId]가 이 역할을 가져간다.
 *
 * 서버는 공개 노드만 렌더한다. 개인 경로를 섞지 않으므로 캐시 경계가 지켜진다.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ nodeId: string }>
}): Promise<Metadata> {
  const { nodeId } = await params
  const node = await loadPublicNodeForRender(nodeId)

  // 접미는 layout의 title template이 붙인다. 여기서 또 붙이면 두 번 나온다.
  if (!node) return { title: '없는 질문입니다' }

  // 해설 첫 문단이 결론이라 미리보기 두 번째 줄로 알맞다
  const lead = node.body.split('\n\n')[0]?.slice(0, 140) ?? ''

  return {
    // title은 socialMeta가 준다. 여기서 또 적으면 두 곳이 갈릴 자리가 생긴다
    ...socialMeta({ path: '/q/' + node.id, title: node.question, description: lead, type: 'article' }),
  }
}

export default async function ReadPage({ params }: { params: Promise<{ nodeId: string }> }) {
  const { nodeId } = await params
  const node = await loadPublicNodeForRender(nodeId)
  if (!node) notFound()
  if (nodeId !== node.id) permanentRedirect('/q/' + node.id)

  const enabled = publicContentEnabled()
  const snapshot = enabled ? await getPublicContent() : null
  const projectedInitialBody = snapshot !== null && publicNodeIndex(snapshot).get(node.id) === node
  const quota = enabled ? null : {
    used: (await getQuota(quotaKeyFromHeaders(await headers()))).used,
    limit: anonDailyLimit(),
  }
  const related = node.related ?? (enabled ? [] : await relatedForDisplay(node.id, undefined, {}))
  const initial: ReadingNode = {
    id: node.id,
    number: node.number,
    question: node.question,
    body: node.body,
    tags: node.tags,
    level: node.level,
    identityScope: node.identityScope,
    category: node.primaryCategory,
    suggestions: node.suggestions.map((s) => ({
      id: s.id,
      text: s.text,
      resolved: s.targetNodeId !== null,
    })),
    related,
  }

  // The immutable node URL matches sitemap/llms; numeric reader URLs remain usable aliases.
  const jsonLd = questionArticleJsonLd({
    question: node.question,
    body: node.body,
    url: `${siteUrl().origin}/q/${node.id}`,
  })

  return (
    <>
      <script
        type="application/ld+json"
        data-account-return-question={node.origin === 'batch' ? `/q/${node.id}` : undefined}
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
      />
      <ReadingView initialNode={initial} initialQuota={quota} projectedInitialBody={projectedInitialBody} />
    </>
  )
}
