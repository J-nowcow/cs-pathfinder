import type { Metadata } from 'next'
import dynamic from 'next/dynamic'
import { publicMap } from '@/lib/public-content/read'
import { socialMeta } from '@/lib/site'

export const revalidate = 0

export const metadata: Metadata = socialMeta({
  path: '/map',
  title: '질문 지도',
  description: '지금까지 올라온 CS 질문을 한눈에 봅니다.',
})

// React Flow는 무겁다. 지도를 열 때만 받는다
const GraphMap = dynamic(() => import('@/components/GraphMap').then((m) => m.GraphMap))

export default async function MapPage() {
  const data = await publicMap()
  return <GraphMap data={data} />
}
