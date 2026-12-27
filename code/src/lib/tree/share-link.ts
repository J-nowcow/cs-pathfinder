import { PREVIOUS_SITE_ORIGIN, PUBLIC_SITE_ORIGIN } from '../site'

export function shareLink(path: unknown, origin: string) {
  if (typeof path !== 'string' || !/^\/t\/[a-z2-9]{12}$/.test(path)) return null
  return new URL(path, origin === PREVIOUS_SITE_ORIGIN ? PUBLIC_SITE_ORIGIN : origin).href
}
