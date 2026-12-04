import { NextRequest } from 'next/server';
import { z } from 'zod';
import { extractVerifiedUser } from '@/lib/ansari/firebase-auth-verify';
import {
  createAdminCohortCode,
  isAdminUser,
  listAdminCohortCodes,
} from '@/lib/ansari/quota';

const createCodeSchema = z.object({
  label: z.string().trim().min(2).max(80).optional(),
  maxUses: z.number().int().min(1).max(500).optional(),
});

export async function GET(request: NextRequest) {
  const verifiedUser = await extractVerifiedUser(request);
  if (!isAdminUser(verifiedUser)) {
    return Response.json({ error: 'Admin privileges required.' }, { status: 403 });
  }
  return Response.json({ codes: listAdminCohortCodes() });
}

export async function POST(request: NextRequest) {
  const verifiedUser = await extractVerifiedUser(request);
  if (!isAdminUser(verifiedUser) || !verifiedUser?.email) {
    return Response.json({ error: 'Admin privileges required.' }, { status: 403 });
  }

  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const parsed = createCodeSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues.map((i) => i.message).join(', ') },
      { status: 422 },
    );
  }

  const created = createAdminCohortCode(
    verifiedUser.email,
    parsed.data.label || 'Summer Cohort 2026',
    parsed.data.maxUses ?? 50,
  );

  return Response.json({ code: created, codes: listAdminCohortCodes() }, { status: 201 });
}
