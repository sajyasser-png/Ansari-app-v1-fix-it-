import { NextRequest } from 'next/server';
import { z } from 'zod';
import { extractVerifiedUser } from '@/lib/ansari/firebase-auth-verify';
import { checkQuota, redeemCohortCode, resolvePrincipal } from '@/lib/ansari/quota';

const redeemSchema = z.object({
  code: z.string().trim().min(4, 'Invitation code is required').max(64),
});

export async function POST(request: NextRequest) {
  const verifiedUser = await extractVerifiedUser(request);
  if (!verifiedUser || !verifiedUser.emailVerified) {
    return Response.json(
      { error: 'Please sign in with Google before activating a Summer Cohort code.' },
      { status: 401 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const parsed = redeemSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues.map((i) => i.message).join(', ') },
      { status: 422 },
    );
  }

  const outcome = await redeemCohortCode(verifiedUser, parsed.data.code);
  if (!outcome.ok) {
    return Response.json({ error: outcome.error }, { status: 403 });
  }

  const principal = await resolvePrincipal(request);
  const quotaResult = await checkQuota(principal);

  return Response.json({
    ok: true,
    cohortName: outcome.cohortName,
    cohortToken: outcome.cohortToken,
    quota: quotaResult.snapshot,
  });
}
