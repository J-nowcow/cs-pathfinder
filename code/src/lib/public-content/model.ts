import type { Catalog } from '@/lib/db/catalog'
import type { MapData } from '@/lib/db/graph'
import type { RootQuestionSummary, SearchableRootSummary } from '@/lib/db/roots'
import type { BoardTree, TreeDetail } from '@/lib/db/trees'
import type { CachedNode } from '@/lib/expand/cache'

// Earlier snapshots can contain suggestions whose targets were withdrawn.
export const PUBLIC_FORMAT = 2
export const PRIVATE_RESPONSE = 'private, no-store'

export type DailyRead = Omit<BoardTree, 'nodeCount'> & Pick<TreeDetail, 'rootNodeId' | 'nodes'>

export type PublicContent = {
  format: typeof PUBLIC_FORMAT
  builtFor: string
  nextPublication: string | null
  featuredSlug: string | null
  nodes: CachedNode[]
  roots: SearchableRootSummary[]
  recentRoots: SearchableRootSummary[]
  trackRoots: RootQuestionSummary[]
  total: number
  daily: DailyRead[]
  map: MapData
  catalog: Catalog
  directLinks?: { signature: string; digests: string[] }
}
