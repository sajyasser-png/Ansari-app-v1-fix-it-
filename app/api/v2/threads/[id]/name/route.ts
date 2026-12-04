import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { renameThread } from '@/lib/ansari/store';

type RouteContext = { params: Promise<{ id: string }> };

const renameSchema = z.object({
  name: z.string().trim().min(1).max(120),
});

async function handleRename(req: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  const body = await req.json().catch(() => ({}));
  const parsed = renameSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Valid thread name is required' }, { status: 422 });
  }
  const updated = renameThread(id, parsed.data.name);
  if (!updated) {
    return NextResponse.json({ id, name: parsed.data.name });
  }
  return NextResponse.json({ id: updated.id, name: updated.name });
}

export async function POST(req: NextRequest, context: RouteContext) {
  return handleRename(req, context);
}

export async function PATCH(req: NextRequest, context: RouteContext) {
  return handleRename(req, context);
}
