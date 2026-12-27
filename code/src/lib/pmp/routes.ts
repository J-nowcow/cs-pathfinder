export const pmpLessonHref = (id: string) =>
  '/learn/pmp/' + encodeURIComponent(id)

export const pmpTermAnchor = (term: string) => 'pmp-term-' + term

const legacyTerm = /^[\p{L}\p{N}][\p{L}\p{N} .()&+'-]{0,79}$/u

export function pmpTermQueryFromHash(hash: string) {
  if (!hash.startsWith('#find=')) return undefined
  try {
    const term = decodeURIComponent(hash.slice(6))
    return legacyTerm.test(term) ? term : undefined
  } catch {
    return undefined
  }
}

export function legacyPmpTarget(hash: string, routes: Record<string, string>) {
  if (!hash.startsWith('#')) return undefined
  try {
    const fragment = decodeURIComponent(hash.slice(1))
    if (Object.hasOwn(routes, fragment)) return routes[fragment]
    const term = fragment.startsWith('glossary/') ? fragment.slice(9).trim() : ''
    if (legacyTerm.test(term)) return '/learn/pmp/terms#find=' + encodeURIComponent(term)
    return undefined
  } catch {
    return undefined
  }
}
