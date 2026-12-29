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
import { byPublication, publicNodeIndex } from '@/lib/public-content/derived'
import { ReadingView, type ReadingNode } from '@/components/ReadingView'

export const dynamic = 'force-dynamic'

type RenderNode = NonNullable<Awaited<ReturnType<typeof loadPublicNodeForRender>>>

function nodeMetadata({ id, question, body }: RenderNode) {
  const excerptEnd = body.indexOf('\n\n')
  const description = body.slice(0, excerptEnd === -1 ? 140 : Math.min(excerptEnd, 140))
  return socialMeta({ path: '/q/' + id, title: question, description, type: 'article' })
}

function readingNode(node: RenderNode, related: ReadingNode['related']): ReadingNode {
  return {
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
}

function articleJsonLd(node: RenderNode) {
  return serializeJsonLd(questionArticleJsonLd({
    question: node.question,
    body: node.body,
    url: `${siteUrl().origin}/q/${node.id}`,
  }))
}

const byPublishedNode = byPublication(() => new Map<string, {
  metadata: ReturnType<typeof nodeMetadata>
  reading: ReadingNode
  article: string
}>())

async function publishedRender(node: RenderNode) {
  if (!publicContentEnabled() || node.body.length > 16_384) return undefined
  const snapshot = await getPublicContent()
  if (!snapshot || publicNodeIndex(snapshot).get(node.id) !== node) return undefined
  const renders = byPublishedNode(snapshot)
  let render = renders.get(node.id)
  if (!render && renders.size < 128) {
    render = { metadata: nodeMetadata(node), reading: readingNode(node, node.related ?? []), article: articleJsonLd(node) }
    renders.set(node.id, render)
  }
  return render
}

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

  return (await publishedRender(node))?.metadata ?? nodeMetadata(node)
}

export default async function ReadPage({ params }: { params: Promise<{ nodeId: string }> }) {
  const { nodeId } = await params
  const node = await loadPublicNodeForRender(nodeId)
  if (!node) notFound()
  if (nodeId !== node.id) permanentRedirect('/q/' + node.id)

  const enabled = publicContentEnabled()
  const prepared = await publishedRender(node)
  const quota = enabled ? null : {
    used: (await getQuota(quotaKeyFromHeaders(await headers()))).used,
    limit: anonDailyLimit(),
  }
  const initial = prepared?.reading ?? readingNode(
    node, node.related ?? (enabled ? [] : await relatedForDisplay(node.id, undefined, {})),
  )
  const article = prepared?.article ?? articleJsonLd(node)

  return (
    <>
      <script
        type="application/ld+json"
        data-account-return-question={node.origin === 'batch' ? `/q/${node.id}` : undefined}
        dangerouslySetInnerHTML={{ __html: article }}
      />
      <ReadingView initialNode={initial} initialQuota={quota} projectedInitialBody={Boolean(prepared)} />
    </>
  )
}
