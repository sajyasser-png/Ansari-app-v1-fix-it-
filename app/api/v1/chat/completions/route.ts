import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  formatFacilitatorError,
  runAnsariFacilitator,
  type FacilitatorInputMessage,
} from '@/lib/ansari/facilitator';

const openAiSchema = z.object({
  model: z.string().optional(),
  messages: z
    .array(
      z.object({
        role: z.enum(['system', 'user', 'assistant']),
        content: z.string(),
      }),
    )
    .min(1),
});

/**
 * OpenAI-compatible Chat Completions endpoint (from iaser-ai/ansari apps/api/src/app/api/v1/chat/completions)
 */
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const parsed = openAiSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: { message: 'Invalid chat completions payload', type: 'invalid_request_error' } },
      { status: 400 },
    );
  }

  const history: FacilitatorInputMessage[] = parsed.data.messages
    .filter((m): m is { role: 'user' | 'assistant'; content: string } => m.role !== 'system')
    .map((m) => ({ role: m.role, content: m.content }));

  if (history.length === 0) {
    return NextResponse.json(
      { error: { message: 'At least one user message is required', type: 'invalid_request_error' } },
      { status: 400 },
    );
  }

  try {
    const result = await runAnsariFacilitator(history, () => {});
    return NextResponse.json({
      id: `chatcmpl-${crypto.randomUUID()}`,
      object: 'chat.completion',
      created: Math.floor(Date.now() / 1000),
      model: result.modelUsed,
      choices: [
        {
          index: 0,
          message: {
            role: 'assistant',
            content: result.fullText,
          },
          finish_reason: 'stop',
        },
      ],
      ansari_sources: result.documents.filter((d) => d.citations?.enabled).map((d) => ({
        title: d.title,
        context: d.context,
      })),
    });
  } catch (err) {
    return NextResponse.json(
      { error: { message: formatFacilitatorError(err), type: 'api_error' } },
      { status: 502 },
    );
  }
}
