import { NextResponse } from 'next/server';
import { getAnalyticsStats } from '@/lib/ansari/store';

export async function GET() {
  return NextResponse.json(getAnalyticsStats());
}
