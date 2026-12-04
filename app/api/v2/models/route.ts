import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';

interface ModelCache {
  models: Array<{ name: string; displayName: string; description: string }>;
  fetchedAt: number;
}

let cachedModels: ModelCache | null = null;
const CACHE_DURATION_MS = 24 * 60 * 60 * 1000; // 24 hours

const DEFAULT_MODELS = [
  { name: 'gemini-4-hydrogen', displayName: 'Gemini 4 Hydrogen (Default Flash)', description: 'Primary optimized multimodal AI model for Ansari.' },
  { name: 'gemini-2.5-flash', displayName: 'Gemini 2.5 Flash', description: 'Fast, versatile model for general tasks and reasoning.' },
  { name: 'gemini-2.5-pro', displayName: 'Gemini 2.5 Pro', description: 'Advanced reasoning and deep analysis model.' },
  { name: 'gemini-2.0-flash', displayName: 'Gemini 2.0 Flash', description: 'High-speed real-time multimodal generation model.' },
  { name: 'gemini-1.5-flash', displayName: 'Gemini 1.5 Flash', description: 'Reliable high-throughput knowledge processing.' },
];

export async function GET(request: NextRequest) {
  const now = Date.now();
  const customKey = request.headers.get('x-ansari-gemini-key')?.trim();
  const apiKey = customKey || process.env.GEMINI_API_KEY;

  if (cachedModels && (now - cachedModels.fetchedAt < CACHE_DURATION_MS)) {
    return NextResponse.json({ models: cachedModels.models, cached: true });
  }

  if (!apiKey) {
    return NextResponse.json({ models: DEFAULT_MODELS, cached: false, fallback: true });
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const pager = await ai.models.list();
    const list: Array<{ name: string; displayName: string; description: string }> = [];

    for await (const m of pager) {
      if (m.name && m.name.includes('gemini')) {
        const cleanName = m.name.replace(/^models\//, '');
        list.push({
          name: cleanName,
          displayName: m.displayName || cleanName,
          description: m.description || 'Google Gemini model',
        });
      }
    }

    if (list.length > 0) {
      // Ensure gemini-4-hydrogen is included if present or prepend it
      cachedModels = {
        models: list,
        fetchedAt: now,
      };
      return NextResponse.json({ models: list, cached: false });
    }
  } catch {
    // Fall back to default list on error
  }

  return NextResponse.json({ models: DEFAULT_MODELS, cached: false, fallback: true });
}
