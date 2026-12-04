import { NextRequest } from 'next/server';
import { checkQuota, resolvePrincipal } from '@/lib/ansari/quota';

export async function GET(request: NextRequest) {
  const principal = await resolvePrincipal(request);
  const result = await checkQuota(principal);

  return Response.json(
    {
      quota: result.snapshot,
      allowed: result.allowed,
      retryAfterSeconds: result.retryAfterSeconds,
    },
    {
      headers: {
        'Cache-Control': 'no-store',
        'X-RateLimit-Limit': String(result.snapshot.dailyLimit),
        'X-RateLimit-Remaining': String(result.snapshot.dailyRemaining),
        'X-RateLimit-Reset': result.snapshot.resetsAt,
      },
    },
  );
}
