import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  formatFacilitatorError,
  runAnsariFacilitator,
} from '@/lib/ansari/facilitator';
import { resolveAnswerCitations } from '@/lib/ansari/citations';

const mcpRequestSchema = z.object({
  question: z.string().min(1, 'Question is required').max(12000),
  language: z.string().max(40).optional(),
});

/**
 * Ansari MCP one-shot structured Q&A endpoint (ported from apps/api/src/app/api/v2/mcp-complete).
 * Returns clean prose + resolved illuminated citations for MCP hosts and external integrations.
 */
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const parsed = mcpRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues.map((i) => i.message).join(', ') },
      { status: 422 },
    );
  }

  try {
    const result = await runAnsariFacilitator(
      [{ role: 'user', content: parsed.data.question }],
      () => {},
      { language: parsed.data.language },
    );

    const { body: cleanBody, citations } = resolveAnswerCitations(
      result.fullText,
      result.documents,
    );

    return NextResponse.json({
      answer: cleanBody,
      rawAnswer: result.fullText,
      citations,
      toolsConsulted: result.trace.map((t) => ({
        tool: t.tool,
        query: t.query,
        resultCount: t.resultCount ?? 0,
      })),
      model: result.modelUsed,
    });
  } catch (err) {
    return NextResponse.json(
      { error: formatFacilitatorError(err) },
      { status: 502 },
    );
  }
}
