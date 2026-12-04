import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createThread, listThreads } from '@/lib/ansari/store';

const createThreadSchema = z.object({
  name: z.string().max(120).optional(),
  id: z.string().max(80).optional(),
});

export async function GET() {
  return NextResponse.json({ threads: listThreads() });
}

export async function POST(request: NextRequest) {
  try {
    const raw = await request.json().catch(() => ({}));
    const parsed = createThreadSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid thread payload' }, { status: 422 });
    }
    const thread = createThread(parsed.data.name || 'New conversation', parsed.data.id);
    return NextResponse.json(thread, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Failed to create thread' }, { status: 500 });
  }
}
