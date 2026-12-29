import { getQuota } from '@/lib/quota'
import { anonDailyLimit, quotaKeyFromHeaders } from '@/lib/quota/key'

export async function GET(request: Request) {
  const { used } = await getQuota(quotaKeyFromHeaders(request.headers))
  return Response.json({ used, limit: anonDailyLimit() }, {
    headers: { 'cache-control': 'private, no-store' },
  })
}
