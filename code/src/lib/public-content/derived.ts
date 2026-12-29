import type { PublicContent } from './model'

type Derived<T> = { variant: string; value: T }

// Only public projections are eligible. Each call site owns one slot, and an
// old request can never retrieve bytes from a different snapshot or variant.
export function byPublication<T>(derive: (snapshot: PublicContent, variant: string) => T) {
  const cache = new WeakMap<PublicContent, Derived<T>>()
  return (snapshot: PublicContent, variant = ''): T => {
    const previous = cache.get(snapshot)
    if (previous?.variant === variant) return previous.value
    const value = derive(snapshot, variant)
    cache.set(snapshot, { variant, value })
    return value
  }
}

export const publicNodeIndex = byPublication(({ nodes }) => {
  const index = new Map<string, PublicContent['nodes'][number]>()
  for (const node of nodes) {
    index.set(node.id, node)
    index.set(String(node.number), node)
  }
  return index
})

export const publicDailyIndex = byPublication(({ daily }) => new Map(daily.map((tree) => [tree.slug, tree])))
