export const pmpLessonHref = (id: string) =>
  '/learn/pmp/' + encodeURIComponent(id)

export const pmpTermAnchor = (term: string) => 'pmp-term-' + term

export function legacyPmpTarget(hash: string, routes: Record<string, string>) {
  if (!hash.startsWith('#')) return undefined
  try {
    const fragment = decodeURIComponent(hash.slice(1))
    return Object.hasOwn(routes, fragment) ? routes[fragment] : undefined
  } catch {
    return undefined
  }
}
