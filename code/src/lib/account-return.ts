import { PREVIOUS_SITE_ORIGIN, PUBLIC_SITE_ORIGIN } from './site'

const accountFragment = '#account?return='
const basicAnchor = '#main-content'
const publicPaths = new Map<string, string[]>([
  ['/', [basicAnchor, '#my-learning', '#questions', '#experiment']],
  ['/me', [basicAnchor, '#account']],
  ['/learn/library', [basicAnchor]],
  ['/learn/progress', [basicAnchor]],
  ['/learn/resources', [basicAnchor, '#purpose-cs', '#purpose-pm', '#purpose-certification']],
  ['/questions', [basicAnchor]],
  ['/cs', [basicAnchor]],
  ['/map', [basicAnchor]],
])
const questionPath = /^\/q\/(?:[1-9][0-9]{0,8}|[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/i

export function accountReturnPath(path: string, hash = '') {
  const anchors = publicPaths.get(path) ?? (questionPath.test(path) ? [basicAnchor] : undefined)
  return anchors ? path + (anchors.includes(hash) ? hash : '') : null
}

export function accountEntryHref({ pathname, hash }: Pick<Location, 'pathname' | 'hash'>, publishedQuestion?: string) {
  const target = questionPath.test(pathname) && publishedQuestion !== pathname
    ? null : accountReturnPath(pathname, hash)
  return PREVIOUS_SITE_ORIGIN + '/me' + (target ? accountFragment + encodeURIComponent(target) : '#account')
}

export function validatedReturnPath(value: unknown) {
  if (typeof value !== 'string') return null
  const [pathname, hash, extra] = value.split('#')
  if (extra !== undefined) return null
  const path = accountReturnPath(pathname, hash === undefined ? '' : '#' + hash)
  return path === value ? path : null
}

export function returnPathFromAccountFragment(hash: string) {
  if (!hash.startsWith(accountFragment)) return null
  try {
    return validatedReturnPath(decodeURIComponent(hash.slice(accountFragment.length)))
  } catch {
    return null
  }
}

export function publicReturnHref(path: string) {
  return PUBLIC_SITE_ORIGIN + path
}
