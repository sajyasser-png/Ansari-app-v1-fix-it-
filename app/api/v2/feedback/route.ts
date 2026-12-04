import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { saveFeedback } from '@/lib/ansari/store';

const feedbackSchema = z.object({
  messageId: z.string().min(1),
  vote: z.enum(['up', 'down']),
  comment: z.string().max(1000).optional(),
});

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const parsed = feedbackSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid feedback payload' }, { status: 422 });
  }
  saveFeedback(parsed.data.messageId, parsed.data.vote, parsed.data.comment);
  return NextResponse.json({ ok: true });
}
