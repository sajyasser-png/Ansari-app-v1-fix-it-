import { NextRequest, NextResponse } from 'next/server';
import { createShare } from '@/lib/ansari/store';
import type { Thread } from '@/lib/ansari/types';

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  const body = (await req.json().catch(() => ({}))) as { thread?: Thread };
  const record = createShare(id, body.thread);
  if (!record) {
    return NextResponse.json({ error: 'Thread not found' }, { status: 404 });
  }
  return NextResponse.json({
    shareId: record.shareId,
    url: `/share/${record.shareId}`,
  });
}
