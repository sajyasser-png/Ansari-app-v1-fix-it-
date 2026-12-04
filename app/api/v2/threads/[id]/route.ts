import { NextRequest, NextResponse } from 'next/server';
import { deleteThread, getThread, renameThread } from '@/lib/ansari/store';
import { z } from 'zod';

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  const thread = getThread(id);
  if (!thread) {
    return NextResponse.json({ error: 'Thread not found' }, { status: 404 });
  }
  return NextResponse.json(thread);
}

const patchSchema = z.object({
  name: z.string().min(1).max(120),
});

export async function PATCH(req: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  const body = await req.json().catch(() => ({}));
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid name' }, { status: 422 });
  }
  const updated = renameThread(id, parsed.data.name);
  if (!updated) {
    return NextResponse.json({ error: 'Thread not found' }, { status: 404 });
  }
  return NextResponse.json(updated);
}

export async function DELETE(_req: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  deleteThread(id);
  return NextResponse.json({ ok: true });
}
