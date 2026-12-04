import { NextRequest, NextResponse } from 'next/server';
import { getThread, getThreadDocuments } from '@/lib/ansari/store';

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  const thread = getThread(id);
  if (!thread) {
    return NextResponse.json({ error: 'Thread not found' }, { status: 404 });
  }
  return NextResponse.json({
    threadId: id,
    messages: getThreadDocuments(id),
  });
}
