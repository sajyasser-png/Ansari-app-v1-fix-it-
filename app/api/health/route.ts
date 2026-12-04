import { NextResponse } from 'next/server';
import { GEMINI_FLASH_MODEL } from '@/lib/ansari/facilitator';

export async function GET() {
  return NextResponse.json({
    status: 'ok',
    service: 'ansari',
    provider: 'gemini',
    model: GEMINI_FLASH_MODEL,
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    tools: [
      'search_quran',
      'search_hadith',
      'search_tafsir_encyclopedia',
      'search_mawsuah',
      'web_search',
      'web_fetch',
      'google_search',
      'url_context',
    ],
  });
}
