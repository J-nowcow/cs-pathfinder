import { createAuthClient } from 'better-auth/react'

/**
 * 브라우저 쪽 인증 손잡이. baseURL을 안 주면 같은 origin의 /api/auth를
 * 본다 — 우리 라우트가 정확히 거기 있다.
 */
export const authClient = createAuthClient()

export const SESSION_UNAVAILABLE_MESSAGE = '로그인 상태를 확인할 수 없어요. 잠시 후 다시 시도해 주세요.'
