'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  BookOpen,
  MessageSquare,
  RefreshCw,
  Share2,
  ThumbsUp,
} from 'lucide-react';
import { AnsariMarkBrass } from '@/components/ansari/AnsariMark';
import type { AnalyticsStats } from '@/lib/ansari/store';

export default function AdminAnalyticsPage() {
  const [stats, setStats] = useState<AnalyticsStats | null>(null);
  const [loading, setLoading] = useState(true);

  const loadStats = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/v2/admin/stats', { cache: 'no-store' });
      if (res.ok) {
        setStats((await res.json()) as AnalyticsStats);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    fetch('/api/v2/admin/stats', { cache: 'no-store' })
      .then((res) => (res.ok ? (res.json() as Promise<AnalyticsStats>) : null))
      .then((data) => {
        if (!cancelled && data) setStats(data);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const toolRows = stats
    ? [
        { label: "Qur'an Search", count: stats.toolUsage.search_quran },
        { label: 'Hadith Search', count: stats.toolUsage.search_hadith },
        { label: 'Mawsuah Fiqh', count: stats.toolUsage.search_mawsuah },
        { label: 'Tafsir Ibn Kathir', count: stats.toolUsage.search_tafsir_encyclopedia },
        { label: 'Google Web Search', count: stats.toolUsage.google_search ?? 0 },
        { label: 'Web Fetch (URL)', count: stats.toolUsage.web_fetch ?? 0 },
        { label: 'URL Context', count: stats.toolUsage.url_context ?? 0 },
      ]
    : [];

  const maxToolCount = Math.max(1, ...toolRows.map((r) => r.count));

  return (
    <div className="relative min-h-screen bg-[var(--ansari-bg)] text-[var(--ansari-fg)] overflow-y-auto">
      <div
        aria-hidden="true"
        className="ansari-paper-grain pointer-events-none fixed inset-0 z-0"
      />

      <div className="relative z-10 mx-auto max-w-4xl px-5 py-8 sm:px-8">
        <header className="mb-8 flex flex-wrap items-center justify-between gap-4 border-b border-[var(--ansari-border)] pb-5">
          <div className="flex items-center gap-3">
            <AnsariMarkBrass height={30} />
            <div>
              <h1 className="font-prose text-[22px] font-semibold text-[var(--ansari-strong)]">
                Ansari Analytics
              </h1>
              <p className="text-[13px] text-[var(--ansari-muted-fg)]">
                Live session telemetry across Islamic search tools and threads
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => void loadStats()}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--ansari-border)] bg-[var(--ansari-card)] px-3.5 py-2 text-[13px] font-medium text-[var(--ansari-strong)] transition-colors hover:bg-[var(--ansari-surface)] cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>

            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--ansari-strong)] px-4 py-2 text-[13px] font-medium text-[var(--ansari-card)] transition-opacity hover:opacity-90"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to Ansari</span>
            </Link>
          </div>
        </header>

        {stats && (
          <div className="space-y-6">
            {/* Summary Cards */}
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <div className="rounded-2xl border border-[var(--ansari-border)] bg-[var(--ansari-card)] p-4">
                <div className="mb-2 flex items-center justify-between text-[var(--ansari-muted-fg)]">
                  <span className="text-[12px] font-medium uppercase tracking-wider">Threads</span>
                  <MessageSquare className="h-4 w-4 text-[var(--ansari-accent)]" />
                </div>
                <p className="font-prose text-[28px] font-semibold text-[var(--ansari-strong)]">
                  {stats.totalThreads}
                </p>
              </div>

              <div className="rounded-2xl border border-[var(--ansari-border)] bg-[var(--ansari-card)] p-4">
                <div className="mb-2 flex items-center justify-between text-[var(--ansari-muted-fg)]">
                  <span className="text-[12px] font-medium uppercase tracking-wider">Questions</span>
                  <BookOpen className="h-4 w-4 text-[var(--ansari-accent)]" />
                </div>
                <p className="font-prose text-[28px] font-semibold text-[var(--ansari-strong)]">
                  {stats.userMessages}
                </p>
              </div>

              <div className="rounded-2xl border border-[var(--ansari-border)] bg-[var(--ansari-card)] p-4">
                <div className="mb-2 flex items-center justify-between text-[var(--ansari-muted-fg)]">
                  <span className="text-[12px] font-medium uppercase tracking-wider">Helpful</span>
                  <ThumbsUp className="h-4 w-4 text-[var(--ansari-accent)]" />
                </div>
                <p className="font-prose text-[28px] font-semibold text-[var(--ansari-strong)]">
                  {stats.feedbackUp}
                  <span className="ml-1.5 text-[13px] font-normal text-[var(--ansari-muted-fg)]">
                    / {stats.feedbackUp + stats.feedbackDown}
                  </span>
                </p>
              </div>

              <div className="rounded-2xl border border-[var(--ansari-border)] bg-[var(--ansari-card)] p-4">
                <div className="mb-2 flex items-center justify-between text-[var(--ansari-muted-fg)]">
                  <span className="text-[12px] font-medium uppercase tracking-wider">Shares</span>
                  <Share2 className="h-4 w-4 text-[var(--ansari-accent)]" />
                </div>
                <p className="font-prose text-[28px] font-semibold text-[var(--ansari-strong)]">
                  {stats.totalShares}
                </p>
              </div>
            </div>

            {/* Islamic Search Tool Usage */}
            <section className="rounded-2xl border border-[var(--ansari-border)] bg-[var(--ansari-card)] p-5">
              <h2 className="mb-4 font-prose text-[17px] font-semibold text-[var(--ansari-strong)]">
                Islamic Search Tools Consulted
              </h2>
              <div className="space-y-3.5">
                {toolRows.map((row) => (
                  <div key={row.label} className="space-y-1.5">
                    <div className="flex items-center justify-between text-[13.5px]">
                      <span className="font-medium text-[var(--ansari-strong)]">{row.label}</span>
                      <span className="text-[var(--ansari-muted-fg)]">{row.count} calls</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--ansari-surface)]">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${Math.round((row.count / maxToolCount) * 100)}%`,
                          backgroundColor: 'var(--ansari-accent)',
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Recent Questions */}
            <section className="rounded-2xl border border-[var(--ansari-border)] bg-[var(--ansari-card)] p-5">
              <h2 className="mb-4 font-prose text-[17px] font-semibold text-[var(--ansari-strong)]">
                Recent Questions
              </h2>
              {stats.recentQueries.length === 0 ? (
                <p className="py-6 text-center font-prose text-[14.5px] italic text-[var(--ansari-muted-fg)]">
                  Ask Ansari a question on the main page to see live tool and citation metrics here.
                </p>
              ) : (
                <div className="divide-y divide-[var(--ansari-border)]/60">
                  {stats.recentQueries.map((item, idx) => (
                    <div
                      key={`${item.threadId}-${idx}`}
                      className="flex flex-wrap items-center justify-between gap-2 py-3 text-[13.5px]"
                    >
                      <p className="min-w-0 flex-1 truncate text-[var(--ansari-strong)]" dir="auto">
                        {item.question}
                      </p>
                      <div className="flex items-center gap-3 text-[12px] text-[var(--ansari-muted-fg)]">
                        <span>{item.sourcesCount} cited folios</span>
                        <span>{new Date(item.timestamp).toLocaleTimeString()}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
