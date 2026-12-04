import { NextRequest, NextResponse } from 'next/server';
import { getShare } from '@/lib/ansari/store';

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  const record = getShare(id);
  if (!record) {
    return NextResponse.json({ error: 'Shared conversation not found' }, { status: 404 });
  }
  return NextResponse.json(record);
}
