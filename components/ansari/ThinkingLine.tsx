'use client';

import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  BookOpen,
  Brain,
  Check,
  ChevronDown,
  ChevronUp,
  Globe,
  Link2,
  Loader2,
  Scale,
  ScrollText,
  Search,
} from 'lucide-react';
import { AnsariMarkPulse } from './AnsariMark';
import type { AnsariToolName, LiveEvent, ToolCallTrace } from '@/lib/ansari/types';

function getToolMeta(tool: AnsariToolName): {
  label: string;
  labelAr: string;
  Icon: React.ComponentType<{ className?: string }>;
} {
  switch (tool) {
    case 'search_quran':
      return { label: "Qur'an", labelAr: 'القرآن الكريم', Icon: BookOpen };
    case 'search_hadith':
      return { label: 'Hadith', labelAr: 'كتب الحديث', Icon: ScrollText };
    case 'search_mawsuah':
      return { label: 'Fiqh', labelAr: 'الموسوعة الفقهية', Icon: Scale };
    case 'search_tafsir_encyclopedia':
      return { label: 'Tafsir', labelAr: 'التفسير', Icon: BookOpen };
    case 'google_search':
    case 'web_search':
      return { label: 'Web Search', labelAr: 'بحث الويب', Icon: Search };
    case 'web_fetch':
      return { label: 'Web Fetch', labelAr: 'جلب رابط', Icon: Globe };
    case 'url_context':
      return { label: 'URL Context', labelAr: 'قراءة رابط', Icon: Link2 };
    default:
      return { label: tool, labelAr: tool, Icon: Search };
  }
}

interface ThinkingLineProps {
  trace?: ToolCallTrace[];
  thought?: string;
  statusMessage?: string;
  statusMessageAr?: string;
  events?: LiveEvent[];
  isWriting?: boolean;
  language?: string;
  promptHint?: string;
}

/**
 * Real-time SSE Live Activity & Thought Stream.
 * Renders instantaneously on Enter (0ms) and streams Gemini Flash thoughts,
 * Google Web Search queries, web_fetch calls, and Islamic retrieval tool events live.
 */
export function ThinkingLine({
  trace = [],
  thought = '',
  statusMessage,
  statusMessageAr,
  events = [],
  isWriting = false,
  language = 'auto',
  promptHint = '',
}: ThinkingLineProps) {
  const [thoughtExpanded, setThoughtExpanded] = useState(true);
  const [userToggledThought, setUserToggledThought] = useState(false);

  const isArabic =
    language === 'Arabic' ||
    /[\u0600-\u06FF]/.test(promptHint) ||
    /[\u0600-\u06FF]/.test(thought) ||
    trace.some((t) => /[\u0600-\u06FF]/.test(t.query));

  const showThoughtBody = userToggledThought ? thoughtExpanded : !isWriting;

  const activeHeadline = isArabic
    ? statusMessageAr || (isWriting ? 'جاري كتابة الإجابة…' : 'جاري التحليل والبحث المباشر…')
    : statusMessage || (isWriting ? 'Writing response…' : 'Analyzing & searching live…');

  const runningToolsCount = trace.filter((t) => t.status === 'searching').length;
  const doneToolsCount = trace.filter((t) => t.status === 'done').length;

  return (
    <motion.div
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.16 }}
      dir={isArabic ? 'rtl' : 'ltr'}
      className="w-full rounded-xl border border-[var(--ansari-border)]/80 bg-[var(--ansari-surface)]/80 px-3.5 py-2.5 text-[13.5px] leading-[1.55] text-[var(--ansari-fg)]"
      role="status"
      aria-live="polite"
    >
      {/* Top live status row */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <div className="flex h-4 w-4 shrink-0 items-center justify-center">
            <AnsariMarkPulse height={14} />
          </div>
          <span className="truncate font-medium text-[var(--ansari-strong)]">
            {activeHeadline}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5 text-[12px] text-[var(--ansari-muted-fg)]">
          <span className="inline-flex items-center gap-1">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--ansari-accent)] animate-pulse" />
            <span>SSE LIVE</span>
          </span>
          {(runningToolsCount > 0 || doneToolsCount > 0) && (
            <span>
              · {doneToolsCount}/{trace.length}
            </span>
          )}
        </div>
      </div>

      {/* Live streaming model thoughts */}
      {thought.trim().length > 0 && (
        <div className="mt-2 rounded-lg border border-[var(--ansari-border)]/60 bg-[var(--ansari-card)]/70">
          <button
            type="button"
            onClick={() => {
              setUserToggledThought(true);
              setThoughtExpanded(!showThoughtBody);
            }}
            className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-[12.5px] font-medium text-[var(--ansari-muted-fg)] hover:text-[var(--ansari-strong)] cursor-pointer"
          >
            <span className="inline-flex items-center gap-1.5">
              <Brain className="h-3.5 w-3.5 text-[var(--ansari-accent)]" />
              <span>{isArabic ? 'مسار التفكير' : 'Thinking'}</span>
            </span>
            {showThoughtBody ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
          {showThoughtBody && (
            <div className="max-h-40 overflow-y-auto border-t border-[var(--ansari-border)]/50 px-2.5 py-2 text-[13px] leading-[1.6] whitespace-pre-wrap text-[var(--ansari-muted-fg)]">
              {thought}
            </div>
          )}
        </div>
      )}

      {/* Live tool calls & web searches */}
      {trace.length > 0 && (
        <div className="mt-2 space-y-1">
          {trace.map((item) => {
            const { label, labelAr, Icon } = getToolMeta(item.tool);
            return (
              <div
                key={item.id}
                className="flex items-center justify-between gap-2 rounded-lg bg-[var(--ansari-card)]/60 px-2.5 py-1.5 text-[12.5px]"
              >
                <div className="flex min-w-0 items-center gap-2">
                  {item.status === 'searching' ? (
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--ansari-accent)]" />
                  ) : item.status === 'done' ? (
                    <Check className="h-3.5 w-3.5 shrink-0 text-[var(--ansari-accent)]" />
                  ) : (
                    <AlertCircle className="h-3.5 w-3.5 shrink-0 text-[var(--ansari-destructive)]" />
                  )}
                  <Icon className="h-3.5 w-3.5 shrink-0 text-[var(--ansari-muted-fg)]" />
                  <span className="shrink-0 font-medium text-[var(--ansari-strong)]">
                    {isArabic ? labelAr : label}
                  </span>
                  {item.query && (
                    <span
                      dir="auto"
                      className="truncate text-[var(--ansari-muted-fg)]"
                      title={item.query}
                    >
                      {item.query}
                    </span>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-1.5 text-[11.5px] text-[var(--ansari-muted-fg)]">
                  {typeof item.resultCount === 'number' && item.status !== 'searching' && (
                    <span>
                      {isArabic ? `${item.resultCount} نتيجة` : `${item.resultCount} found`}
                    </span>
                  )}
                  {typeof item.durationMs === 'number' && (
                    <span>{item.durationMs}ms</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Fallback timeline line when no tools/thoughts have fired yet (exact instant Enter state) */}
      {trace.length === 0 && thought.trim().length === 0 && events.length > 0 && (
        <div className="mt-1.5 flex items-center gap-1.5 text-[12.5px] text-[var(--ansari-muted-fg)]">
          <Loader2 className="h-3 w-3 shrink-0 animate-spin text-[var(--ansari-accent)]" />
          <span className="truncate">
            {isArabic
              ? events[events.length - 1]?.labelAr || events[events.length - 1]?.label
              : events[events.length - 1]?.label}
          </span>
        </div>
      )}
    </motion.div>
  );
}

/**
 * Compact collapsible summary of thoughts & tools used on completed assistant answers.
 */
export function CompletedActivityBar({
  thoughts,
  trace = [],
  isArabic = false,
}: {
  thoughts?: string;
  trace?: ToolCallTrace[];
  isArabic?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const hasThoughts = Boolean(thoughts && thoughts.trim().length > 0);
  const hasTrace = trace.length > 0;
  if (!hasThoughts && !hasTrace) return null;

  return (
    <div
      dir={isArabic ? 'rtl' : 'ltr'}
      className="mb-3 rounded-xl border border-[var(--ansari-border)]/70 bg-[var(--ansari-surface)]/55 text-[13px]"
    >
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-[12.5px] text-[var(--ansari-muted-fg)] hover:text-[var(--ansari-strong)] cursor-pointer"
      >
        <span className="inline-flex items-center gap-1.5">
          <Brain className="h-3.5 w-3.5 text-[var(--ansari-accent)]" />
          <span>
            {isArabic
              ? `التفكير والأدوات (${trace.length})`
              : `Thoughts & Tools (${trace.length})`}
          </span>
        </span>
        {open ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
      </button>

      {open && (
        <div className="space-y-2 border-t border-[var(--ansari-border)]/60 px-3 py-2.5">
          {hasThoughts && (
            <div className="max-h-48 overflow-y-auto rounded-lg bg-[var(--ansari-card)]/70 p-2.5 text-[13px] leading-[1.6] whitespace-pre-wrap text-[var(--ansari-muted-fg)]">
              {thoughts}
            </div>
          )}
          {hasTrace && (
            <div className="space-y-1">
              {trace.map((item) => {
                const { label, labelAr, Icon } = getToolMeta(item.tool);
                return (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 rounded-lg bg-[var(--ansari-card)]/60 px-2.5 py-1 text-[12.5px]"
                  >
                    <div className="flex min-w-0 items-center gap-1.5">
                      <Icon className="h-3.5 w-3.5 shrink-0 text-[var(--ansari-muted-fg)]" />
                      <span className="shrink-0 font-medium text-[var(--ansari-strong)]">
                        {isArabic ? labelAr : label}
                      </span>
                      {item.query && (
                        <span dir="auto" className="truncate text-[var(--ansari-muted-fg)]">
                          {item.query}
                        </span>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5 text-[11.5px] text-[var(--ansari-muted-fg)]">
                      {typeof item.resultCount === 'number' && (
                        <span>
                          {isArabic ? `${item.resultCount} نتيجة` : `${item.resultCount} found`}
                        </span>
                      )}
                      {typeof item.durationMs === 'number' && <span>{item.durationMs}ms</span>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Quiet pulsing Ansari emblem beneath a streaming answer while text is arriving.
 */
export function GeneratingMark() {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="py-1.5"
      aria-label="Ansari is writing"
    >
      <AnsariMarkPulse height={20} />
    </motion.div>
  );
}
