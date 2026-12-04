import { NextRequest } from 'next/server';
import { z } from 'zod';
import {
  appendMessage,
  ensureThread,
  renameThread,
} from '@/lib/ansari/store';
import {
  formatFacilitatorError,
  generateThreadTitle,
  runAnsariFacilitator,
  type FacilitatorInputMessage,
} from '@/lib/ansari/facilitator';
import {
  checkQuota,
  recordQuotaUsage,
  resolvePrincipal,
  type QuotaCheckResult,
  type RequestPrincipal,
} from '@/lib/ansari/quota';
import type { StreamFrame } from '@/lib/ansari/types';

type RouteContext = { params: Promise<{ id: string }> };

const chatRequestSchema = z.object({
  message: z.string().min(1, 'Message is required').max(12000),
  language: z.string().max(40).optional(),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string(),
      }),
    )
    .optional(),
});

const SSE_HEADERS = {
  'Content-Type': 'text/event-stream; charset=utf-8',
  'Cache-Control': 'no-cache, no-transform',
  Connection: 'keep-alive',
};

function createFallbackPrincipal(): RequestPrincipal {
  return {
    key: 'guest:fallback',
    uid: null,
    email: null,
    emailVerified: false,
    tier: 'guest',
  };
}

function createFallbackQuotaCheck(): QuotaCheckResult {
  return {
    allowed: true,
    status: 200,
    retryAfterSeconds: 0,
    snapshot: {
      tier: 'guest',
      tierLabel: 'Guest',
      tierLabelAr: 'زائر',
      dailyLimit: 3,
      dailyUsed: 0,
      dailyRemaining: 3,
      minuteLimit: 2,
      minuteUsed: 0,
      dailyTokenLimit: 15000,
      dailyTokensUsed: 0,
      maxToolCalls: 6,
      resetsAt: new Date(Date.now() + 86_400_000).toISOString(),
      backend: 'memory',
    },
  };
}

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const { id: threadId } = await context.params;

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return Response.json({ error: 'Invalid JSON body' }, { status: 400 });
    }

    const parsed = chatRequestSchema.safeParse(body);
    if (!parsed.success) {
      return Response.json(
        { error: parsed.error.issues.map((i) => i.message).join(', ') },
        { status: 422 },
      );
    }

    const { message, language, history: clientHistory } = parsed.data;
    const customApiKey = request.headers.get('x-ansari-gemini-key')?.trim() || undefined;
    const customModel = request.headers.get('x-ansari-model')?.trim() || undefined;

    // Quota Interceptor Middleware: authenticate principal and enforce Sliding Window + Token limits
    let principal: RequestPrincipal;
    let quotaCheck: QuotaCheckResult;
    try {
      principal = await resolvePrincipal(request);
      quotaCheck = await checkQuota(principal);
    } catch (err) {
      console.warn('[ansari] Quota check failed, falling back gracefully:', err);
      principal = createFallbackPrincipal();
      quotaCheck = createFallbackQuotaCheck();
    }

    if (!quotaCheck.allowed) {
      const isAr = language === 'Arabic';
      return Response.json(
        {
          error: isAr
            ? quotaCheck.reasonAr || quotaCheck.reason
            : quotaCheck.reason || 'Rate limit exceeded.',
          code: 'QUOTA_EXCEEDED',
          retryAfterSeconds: quotaCheck.retryAfterSeconds,
          quota: quotaCheck.snapshot,
        },
        {
          status: 429,
          headers: {
            'Retry-After': String(quotaCheck.retryAfterSeconds),
            'X-RateLimit-Limit': String(quotaCheck.snapshot.dailyLimit),
            'X-RateLimit-Remaining': String(Math.max(0, quotaCheck.snapshot.dailyRemaining)),
            'X-RateLimit-Reset': quotaCheck.snapshot.resetsAt,
          },
        },
      );
    }

    const thread = ensureThread(threadId, 'New conversation', clientHistory);
    const isFirstTurn = thread.messages.length === 0;

    appendMessage(threadId, { role: 'user', content: message });

    const facilitatorHistory: FacilitatorInputMessage[] = thread.messages.map((m) => ({
      role: m.role,
      content: m.content,
    }));

    const encoder = new TextEncoder();

    const stream = new ReadableStream({
      async start(controller) {
        let closed = false;

        const sendFrame = (frame: StreamFrame) => {
          if (closed) return;
          try {
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(frame)}\n\n`));
          } catch {
            closed = true;
          }
        };

        const heartbeat = setInterval(() => {
          if (!closed) {
            try {
              controller.enqueue(encoder.encode(`: heartbeat\n\n`));
            } catch {
              closed = true;
            }
          }
        }, 15000);

        try {
          sendFrame({
            type: 'status',
            phase: 'connected',
            message: 'Request received — starting live stream…',
            messageAr: 'تم استلام الطلب — بدء البث المباشر…',
            ts: Date.now(),
          });

          const result = await runAnsariFacilitator(facilitatorHistory, sendFrame, {
            language,
            maxToolCalls: quotaCheck.snapshot.maxToolCalls,
            apiKey: customApiKey,
            model: customModel,
          });

          const savedMsg = appendMessage(threadId, {
            role: 'assistant',
            content: result.fullText,
            documents: result.documents,
            trace: result.trace,
          });

          try {
            const updatedQuota = await recordQuotaUsage(principal, result.tokenUsage);
            sendFrame({ type: 'quota', quota: updatedQuota });
          } catch (quotaErr) {
            console.warn('[ansari] recordQuotaUsage failed:', quotaErr);
          }

          sendFrame({ type: 'message_id', id: savedMsg.id });

          if (isFirstTurn) {
            const title = await generateThreadTitle(message, customApiKey, customModel).catch(() => null);
            if (title) {
              renameThread(threadId, title);
              sendFrame({ type: 'title', title });
            }
          }
          sendFrame({ type: 'done' });
        } catch (err) {
          sendFrame({ type: 'error', message: formatFacilitatorError(err) });
        } finally {
          clearInterval(heartbeat);
          if (!closed) {
            closed = true;
            try {
              controller.close();
            } catch {
              // Already closed
            }
          }
        }
      },
    });

    return new Response(stream, {
      headers: {
        ...SSE_HEADERS,
        'X-RateLimit-Limit': String(quotaCheck.snapshot.dailyLimit),
        'X-RateLimit-Remaining': String(quotaCheck.snapshot.dailyRemaining),
        'X-RateLimit-Reset': quotaCheck.snapshot.resetsAt,
      },
    });
  } catch (err) {
    console.error('[ansari] Unhandled chat route error:', err);
    return Response.json(
      { error: formatFacilitatorError(err) || 'Unexpected server error while processing chat request.' },
      { status: 500 },
    );
  }
}
