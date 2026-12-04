'use client';

import React, { useMemo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  BookOpen,
  Check,
  Copy,
  RotateCcw,
  Share2,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react';
import type { Citation, DocumentBlock, ToolCallTrace } from '@/lib/ansari/types';
import {
  isMostlyArabic,
  resolveAnswerCitations,
  stripStreamingCitations,
  toSuperscript,
} from '@/lib/ansari/citations';
import { SafetyCard } from './SafetyCard';
import { CompletedActivityBar } from './ThinkingLine';

interface AnswerProseProps {
  content: string;
  documents?: DocumentBlock[];
  thoughts?: string;
  trace?: ToolCallTrace[];
  streaming?: boolean;
  feedback?: 'up' | 'down' | null;
  onOpenSources?: (citations: Citation[], marker?: number) => void;
  onFeedback?: (vote: 'up' | 'down') => void;
  onShare?: () => void;
  onRetry?: () => void;
  showActions?: boolean;
}

/**
 * Replaces inline `[N]` markers in text nodes with interactive superscript citation buttons.
 */
function renderChildrenWithMarkers(
  children: React.ReactNode,
  citations: Citation[],
  onMarkerClick: (marker: number) => void,
): React.ReactNode {
  const validMarkers = new Set(citations.map((c) => c.marker));

  return React.Children.map(children, (child, idx) => {
    if (typeof child !== 'string') return child;
    const parts = child.split(/(\[\d+\])/g);
    if (parts.length === 1) return child;

    return (
      <React.Fragment key={idx}>
        {parts.map((part, i) => {
          const m = /^\[(\d+)\]$/.exec(part);
          if (!m) return part;
          const num = Number(m[1]);
          if (!validMarkers.has(num)) return null;
          return (
            <button
              key={i}
              type="button"
              onClick={() => onMarkerClick(num)}
              title={`Inspect source ${num}`}
              className="mx-0.5 inline-flex -translate-y-0.5 items-center justify-center rounded px-1 py-0 text-[12px] font-semibold leading-none text-[var(--ansari-accent)] transition-colors hover:bg-[var(--ansari-accent-soft)] cursor-pointer"
            >
              {toSuperscript(num)}
            </button>
          );
        })}
      </React.Fragment>
    );
  });
}

export function AnswerProse({
  content,
  documents = [],
  thoughts,
  trace,
  streaming = false,
  feedback = null,
  onOpenSources,
  onFeedback,
  onShare,
  onRetry,
  showActions = true,
}: AnswerProseProps) {
  const [copied, setCopied] = useState(false);

  const { body, citations } = useMemo(() => {
    if (streaming) {
      return {
        body: stripStreamingCitations(content),
        citations: [] as Citation[],
      };
    }
    return resolveAnswerCitations(content, documents);
  }, [content, documents, streaming]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(body);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const handleOpenMarker = (marker: number) => {
    onOpenSources?.(citations, marker);
  };

  const isArabicBlock = isMostlyArabic(body);

  return (
    <div className="w-full" dir={isArabicBlock ? 'rtl' : 'ltr'}>
      {!streaming && (thoughts || (trace && trace.length > 0)) && (
        <CompletedActivityBar
          thoughts={thoughts}
          trace={trace}
          isArabic={isArabicBlock}
        />
      )}

      <div
        className={`ansari-prose font-normal text-[var(--ansari-fg)] ${
          isArabicBlock
            ? 'text-[15.5px] leading-[1.8]'
            : 'text-[15px] leading-[1.7]'
        }`}
      >
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          components={{
            h1: ({ children }) => (
              <h2 className="mt-5 mb-2 text-[18px] font-semibold leading-snug text-[var(--ansari-strong)] first:mt-0">
                {renderChildrenWithMarkers(children, citations, handleOpenMarker)}
              </h2>
            ),
            h2: ({ children }) => (
              <h3 className="mt-4 mb-1.5 text-[16.5px] font-semibold leading-snug text-[var(--ansari-strong)] first:mt-0">
                {renderChildrenWithMarkers(children, citations, handleOpenMarker)}
              </h3>
            ),
            h3: ({ children }) => (
              <h4 className="mt-3.5 mb-1.5 text-[15.5px] font-medium leading-snug text-[var(--ansari-strong)] first:mt-0">
                {renderChildrenWithMarkers(children, citations, handleOpenMarker)}
              </h4>
            ),
            p: ({ children }) => {
              const textContent = React.Children.toArray(children)
                .filter((c) => typeof c === 'string')
                .join(' ');
              const arabicPara = !isArabicBlock && isMostlyArabic(textContent);
              return (
                <p
                  dir={arabicPara ? 'rtl' : 'auto'}
                  className={`mb-3.5 last:mb-0 ${
                    arabicPara
                      ? 'my-3 rounded-xl bg-[var(--ansari-surface)]/75 px-3.5 py-2.5 text-right text-[15.5px] leading-[1.85] text-[var(--ansari-strong)]'
                      : ''
                  }`}
                >
                  {renderChildrenWithMarkers(children, citations, handleOpenMarker)}
                </p>
              );
            },
            ul: ({ children }) => (
              <ul className="mb-3.5 list-disc space-y-1.5 ps-5 marker:text-[var(--ansari-muted-fg)]">
                {children}
              </ul>
            ),
            ol: ({ children }) => (
              <ol className="mb-3.5 list-decimal space-y-1.5 ps-5 marker:text-[var(--ansari-muted-fg)]">
                {children}
              </ol>
            ),
            li: ({ children }) => (
              <li className="leading-[1.7]">
                {renderChildrenWithMarkers(children, citations, handleOpenMarker)}
              </li>
            ),
            strong: ({ children }) => (
              <strong className="font-semibold text-[var(--ansari-strong)]">
                {renderChildrenWithMarkers(children, citations, handleOpenMarker)}
              </strong>
            ),
            em: ({ children }) => (
              <em className="italic">
                {renderChildrenWithMarkers(children, citations, handleOpenMarker)}
              </em>
            ),
            blockquote: ({ children }) => (
              <blockquote className="my-3.5 border-s-2 border-[var(--ansari-accent)] bg-[var(--ansari-surface)]/65 py-2 px-3.5 text-[var(--ansari-strong)] rounded-e-lg">
                {children}
              </blockquote>
            ),
            hr: () => <hr className="my-4 border-[var(--ansari-border)]" />,
            a: ({ href, children }) => {
              const safeHref =
                href && /^https?:\/\//i.test(href) ? href : undefined;
              return (
                <a
                  href={safeHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-normal text-[var(--ansari-strong)] underline decoration-[var(--ansari-muted-fg)] underline-offset-4 hover:decoration-[var(--ansari-accent)]"
                >
                  {children}
                </a>
              );
            },
            code: ({ children }) => (
              <code className="rounded bg-[var(--ansari-surface)] px-1.5 py-0.5 font-mono text-[13.5px] text-[var(--ansari-strong)]">
                {children}
              </code>
            ),
          }}
        >
          {body}
        </ReactMarkdown>
      </div>

      {/* Quiet SafetyCard if crisis helplines were surfaced */}
      {!streaming && /naseeha|1-866-627-3342|amala youth hopeline/i.test(body) && (
        <SafetyCard />
      )}

      {/* Footnote source references */}
      {!streaming && citations.length > 0 && (
        <div
          dir="ltr"
          className="mt-4 flex flex-wrap items-center gap-2 border-t border-[var(--ansari-border)]/70 pt-3.5"
        >
          {citations.map((citation) => (
            <button
              key={`${citation.marker}-${citation.reference}`}
              type="button"
              onClick={() => handleOpenMarker(citation.marker)}
              className="group inline-flex max-w-[260px] items-center gap-1.5 rounded-full border border-[var(--ansari-border)] bg-[var(--ansari-surface)]/75 px-3 py-1 text-left text-[12.5px] text-[var(--ansari-fg)] transition-colors hover:border-[var(--ansari-accent)] hover:bg-[var(--ansari-card)] cursor-pointer"
            >
              <span className="font-semibold text-[var(--ansari-accent)]">
                {toSuperscript(citation.marker)}
              </span>
              <span className="truncate font-normal">
                {citation.reference}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Subtle Answer Action Bar */}
      {!streaming && showActions && body.length > 0 && (
        <div dir="ltr" className="mt-3 flex flex-wrap items-center gap-1 text-[var(--ansari-muted-fg)]">
          {citations.length > 0 && onOpenSources && (
            <button
              type="button"
              onClick={() => onOpenSources(citations)}
              className="mr-1 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[12.5px] font-medium text-[var(--ansari-strong)] transition-colors hover:bg-[var(--ansari-surface)] cursor-pointer"
            >
              <BookOpen className="h-3.5 w-3.5 text-[var(--ansari-accent)]" />
              <span>
                {citations.length} {citations.length === 1 ? 'source' : 'sources'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={handleCopy}
            title="Copy answer"
            aria-label="Copy answer"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full transition-colors hover:bg-[var(--ansari-surface)] hover:text-[var(--ansari-strong)] cursor-pointer"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-[var(--ansari-accent)]" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
          </button>

          {onShare && (
            <button
              type="button"
              onClick={onShare}
              title="Share conversation"
              aria-label="Share conversation"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full transition-colors hover:bg-[var(--ansari-surface)] hover:text-[var(--ansari-strong)] cursor-pointer"
            >
              <Share2 className="h-3.5 w-3.5" />
            </button>
          )}

          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              title="Regenerate answer"
              aria-label="Regenerate answer"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full transition-colors hover:bg-[var(--ansari-surface)] hover:text-[var(--ansari-strong)] cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          )}

          {onFeedback && (
            <>
              <button
                type="button"
                onClick={() => onFeedback('up')}
                title="Helpful answer"
                aria-label="Helpful answer"
                className={`inline-flex h-8 w-8 items-center justify-center rounded-full transition-colors hover:bg-[var(--ansari-surface)] cursor-pointer ${
                  feedback === 'up'
                    ? 'text-[var(--ansari-accent)]'
                    : 'hover:text-[var(--ansari-strong)]'
                }`}
              >
                <ThumbsUp className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onFeedback('down')}
                title="Needs improvement"
                aria-label="Needs improvement"
                className={`inline-flex h-8 w-8 items-center justify-center rounded-full transition-colors hover:bg-[var(--ansari-surface)] cursor-pointer ${
                  feedback === 'down'
                    ? 'text-[var(--ansari-destructive)]'
                    : 'hover:text-[var(--ansari-strong)]'
                }`}
              >
                <ThumbsDown className="h-3.5 w-3.5" />
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
