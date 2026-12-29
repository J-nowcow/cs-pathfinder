import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readPublicContent } from '@/lib/public-content/store'

const fetchStore = vi.fn(async () => Response.json({ result: null }))

beforeEach(() => {
  vi.stubGlobal('fetch', fetchStore)
  fetchStore.mockClear()
  for (const key of [
    'VERCEL_ENV', 'PUBLIC_CONTENT_ENABLED', 'PUBLIC_CONTENT_KV_REST_API_URL',
    'PUBLIC_CONTENT_KV_REST_API_TOKEN', 'PUBLIC_CONTENT_REDIS_URL',
    'PUBLIC_CONTENT_REDIS_TOKEN', 'PUBLIC_CONTENT_NAMESPACE',
  ]) vi.stubEnv(key, undefined)
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

function managedPair() {
  vi.stubEnv('PUBLIC_CONTENT_KV_REST_API_URL', 'https://redis.example.test')
  vi.stubEnv('PUBLIC_CONTENT_KV_REST_API_TOKEN', 'managed-placeholder')
}

describe('public content rollout configuration', () => {
  it('leaves the snapshot inactive even with a complete production binding', async () => {
    vi.stubEnv('VERCEL_ENV', 'production')
    managedPair()
    await expect(readPublicContent()).resolves.toBeNull()
    expect(fetchStore).not.toHaveBeenCalled()
  })

  it('uses the managed REST pair and fixed production namespace', async () => {
    vi.stubEnv('VERCEL_ENV', 'production')
    vi.stubEnv('PUBLIC_CONTENT_ENABLED', '1')
    vi.stubEnv('PUBLIC_CONTENT_REDIS_URL', 'rediss://user:raw-placeholder@redis.example.test')
    vi.stubEnv('PUBLIC_CONTENT_REDIS_TOKEN', 'legacy-placeholder')
    vi.stubEnv('PUBLIC_CONTENT_NAMESPACE', 'must-not-be-used')
    managedPair()
    await expect(readPublicContent()).resolves.toBeNull()
    expect(fetchStore).toHaveBeenCalledWith(new URL('https://redis.example.test'), expect.objectContaining({
      redirect: 'error',
      headers: expect.objectContaining({ authorization: 'Bearer managed-placeholder' }),
      body: JSON.stringify(['GET', '{starskein-production-v1:public}:pointer']),
    }))
  })

  it('rejects incomplete pairs and raw Redis URLs without fetching', async () => {
    vi.stubEnv('PUBLIC_CONTENT_ENABLED', '1')
    vi.stubEnv('PUBLIC_CONTENT_KV_REST_API_URL', 'https://redis.example.test')
    vi.stubEnv('PUBLIC_CONTENT_REDIS_URL', 'http://localhost:4321')
    vi.stubEnv('PUBLIC_CONTENT_REDIS_TOKEN', 'local-placeholder')
    vi.stubEnv('PUBLIC_CONTENT_NAMESPACE', 'local-fixture')
    await expect(readPublicContent()).rejects.toThrow('Incomplete public content store configuration')
    vi.stubEnv('PUBLIC_CONTENT_KV_REST_API_URL', undefined)
    vi.stubEnv('PUBLIC_CONTENT_REDIS_URL', 'rediss://user:raw-placeholder@redis.example.test')
    await expect(readPublicContent()).rejects.toThrow('Invalid public content store endpoint')
    expect(fetchStore).not.toHaveBeenCalled()
  })
})
