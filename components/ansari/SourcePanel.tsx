'use client';

import React, { useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { BookOpen, ExternalLink, X } from 'lucide-react';
import type { Citation } from '@/lib/ansari/types';
import { sourceKindLabel, toSuperscript } from '@/lib/ansari/citations';

interface SourcePanelProps {
  open: boolean;
  citations: Citation[];
  activeMarker: number | null;
  onClose: () => void;
}

/**
 * One cited source rendered as an "Illuminated Folio":
 * Quiet source kind label -> Superscript marker + Reference -> Book/Grades ->
 * Brass ornament rule (——— ۝ ———) -> Amiri Arabic passage -> Literata translation -> Link.
 */
function SourceFolio({
  citation,
  highlighted,
}: {
  citation: Citation;
  highlighted: boolean;
}) {
  return (
    <article
      id={`source-folio-${citation.marker}`}
      className="rounded-2xl border p-5 transition-colors duration-300"
      style={{
        backgroundColor: 'var(--ansari-card)',
        borderColor: highlighted ? 'var(--ansari-accent)' : 'var(--ansari-border)',
        boxShadow: highlighted
          ? '0 0 0 1px var(--ansari-accent)'
          : '0 1px 3px rgba(28,25,23,0.04)',
      }}
    >
      <div className="space-y-1">
        <p className="text-[11px] font-semibold tracking-[0.12em] uppercase text-[var(--ansari-muted-fg)]">
          {sourceKindLabel(citation.sourceType)}
        </p>

        <h3 className="text-[15.5px] font-semibold leading-snug text-[var(--ansari-strong)]">
          <span className="mr-1 font-medium text-[var(--ansari-accent)]">
            {toSuperscript(citation.marker)}
          </span>
          {citation.reference}
        </h3>

        {citation.title && (
          <p className="text-[13px] leading-snug text-[var(--ansari-muted-fg)]">
            {citation.title}
          </p>
        )}

        {citation.chapter && (
          <p className="text-[12.5px] text-[var(--ansari-muted-fg)]" dir="auto">
            {citation.chapter}
          </p>
        )}

        {citation.grades && citation.grades.length > 0 && (
          <div className="pt-1.5">
            <span className="inline-block rounded-md bg-[var(--ansari-surface)] px-2 py-0.5 text-[11.5px] font-medium text-[var(--ansari-muted-fg)]">
              {citation.grades.join(' · ')}
            </span>
          </div>
        )}
      </div>

      {citation.arabicText && (
        <div className="mt-3.5">
          <div className="mb-2.5 flex items-center gap-3 opacity-75" aria-hidden="true">
            <div className="h-px flex-1 bg-[var(--ansari-accent)] opacity-45" />
            <span className="text-[13px] leading-none text-[var(--ansari-accent)]">
              ۝
            </span>
            <div className="h-px flex-1 bg-[var(--ansari-accent)] opacity-45" />
          </div>
          <p
            dir="rtl"
            lang="ar"
            className="text-right text-[15.5px] font-normal leading-[1.85] text-[var(--ansari-strong)] select-text"
          >
            {citation.arabicText}
          </p>
        </div>
      )}

      {citation.englishText && (
        <div className={citation.arabicText ? 'mt-3.5 border-t border-[var(--ansari-border)]/60 pt-3' : 'mt-3'}>
          <p className="text-[14.5px] font-normal leading-[1.65] text-[var(--ansari-fg)] select-text">
            {citation.englishText}
          </p>
        </div>
      )}

      {citation.externalUrl && (
        <div className="mt-4 pt-1">
          <a
            href={citation.externalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--ansari-strong)] underline decoration-[var(--ansari-border)] underline-offset-4 transition-colors hover:decoration-[var(--ansari-accent)]"
          >
            <span>{citation.externalLabel || 'Open original source'}</span>
            <ExternalLink className="h-3.5 w-3.5 text-[var(--ansari-muted-fg)]" />
          </a>
        </div>
      )}
    </article>
  );
}

export function SourcePanel({
  open,
  citations,
  activeMarker,
  onClose,
}: SourcePanelProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open || activeMarker === null) return;
    const timer = setTimeout(() => {
      const el = scrollRef.current?.querySelector(`#source-folio-${activeMarker}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 120);
    return () => clearTimeout(timer);
  }, [open, activeMarker]);

  return (
    <AnimatePresence>
      {open && (
        <>
          {/* Mobile backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 z-40 bg-black/45 backdrop-blur-[2px] lg:hidden"
          />

          <motion.aside
            initial={{ x: 380, opacity: 0.7 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 380, opacity: 0.7 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            aria-label="Cited sources"
            className="fixed inset-y-0 right-0 z-50 flex w-full max-w-[390px] flex-col border-l backdrop-blur-xl lg:static lg:z-auto lg:w-[380px] lg:shrink-0"
            style={{
              backgroundColor: 'var(--ansari-panel-wash)',
              borderColor: 'var(--ansari-border)',
            }}
          >
            <div className="flex items-center justify-between border-b border-[var(--ansari-border)]/70 px-5 py-4">
              <div className="flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-[var(--ansari-accent)]" />
                <h2 className="font-prose text-[16px] font-semibold text-[var(--ansari-strong)]">
                  Sources
                </h2>
                <span className="rounded-full bg-[var(--ansari-surface)] px-2 py-0.5 text-[11.5px] font-medium text-[var(--ansari-muted-fg)]">
                  {citations.length}
                </span>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close sources panel"
                className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--ansari-muted-fg)] transition-colors hover:bg-[var(--ansari-surface)] hover:text-[var(--ansari-strong)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div ref={scrollRef} className="flex-1 space-y-4 overflow-y-auto p-4 pb-8">
              {citations.length === 0 ? (
                <p className="py-12 text-center font-prose text-[15px] italic text-[var(--ansari-muted-fg)]">
                  No primary source folios attached to this answer.
                </p>
              ) : (
                citations.map((citation) => (
                  <SourceFolio
                    key={`${citation.marker}-${citation.reference}`}
                    citation={citation}
                    highlighted={activeMarker === citation.marker}
                  />
                ))
              )}
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
