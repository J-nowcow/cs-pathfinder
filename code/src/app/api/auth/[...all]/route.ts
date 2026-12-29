import { getAuth } from '@/lib/auth'
import { hasSessionCookie, noteSessionLookupFailure, readUserId, sessionLookupUnavailable } from '@/lib/auth/session'

function sessionUnavailable() {
  return Response.json({ error: 'session_unavailable' }, {
    status: 503, headers: { 'cache-control': 'private, no-store' },
  })
}

/**
 * better-auth의 모든 경로가 여기로 든다 — /api/auth/sign-in/social,
 * /api/auth/callback/google, /api/auth/get-session 전부.
 *
 * 인스턴스가 async(풀을 기다린다)라 toNextJsHandler를 못 쓰고 직접 넘긴다.
 * handler는 표준 Request→Response라 그대로 반환하면 된다.
 */
export async function GET(request: Request): Promise<Response> {
  if (new URL(request.url).pathname.replace(/\/$/, '') !== '/api/auth/get-session') {
    const auth = await getAuth()
    return auth.handler(request)
  }
  const headers = { 'cache-control': 'private, no-store' }
  if (!hasSessionCookie(request.headers)) return Response.json(null, { headers })
  if (!sessionLookupUnavailable()) {
    try {
      const auth = await getAuth()
      const response = await auth.handler(request)
      if (response.status < 500) return response
    } catch {
      // A failed lookup cannot confirm that a cookie is invalid.
    }
    noteSessionLookupFailure()
  }
  return sessionUnavailable()
}

export async function POST(request: Request): Promise<Response> {
  const path = new URL(request.url).pathname.replace(/\/$/, '')
  const signOut = path === '/api/auth/sign-out'
  if (signOut || path === '/api/auth/delete-user') {
    const owner = await readUserId(request.headers, true).catch(() => undefined)
    if (owner === undefined) return sessionUnavailable()
    if (!owner && !signOut) {
      return Response.json({ error: 'unauthorized' }, {
        status: 401, headers: { 'cache-control': 'private, no-store' },
      })
    }
    const auth = await getAuth()
    const response = await auth.handler(request)
    if (response.status >= 500) return sessionUnavailable()
    if (owner && ((signOut && response.ok) || response.status === 401)) {
      const currentOwner = await readUserId(request.headers, true).catch(() => undefined)
      // Better Auth can acknowledge sign-out even if session deletion failed.
      if (currentOwner === undefined || (signOut && response.ok && currentOwner)) return sessionUnavailable()
    }
    return response
  }
  const auth = await getAuth()
  return auth.handler(request)
}
