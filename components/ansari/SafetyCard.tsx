'use client';

import React from 'react';
import { HeartHandshake, Phone } from 'lucide-react';

/**
 * Quiet Ansari SafetyCard — rendered only when an answer includes Muslim-aware crisis helplines.
 */
export function SafetyCard() {
  return (
    <div
      dir="ltr"
      className="mt-5 rounded-2xl border border-[var(--ansari-border)] p-4.5"
      style={{ backgroundColor: 'var(--ansari-surface)' }}
    >
      <div className="mb-2.5 flex items-center gap-2 text-[var(--ansari-strong)]">
        <HeartHandshake className="h-4 w-4 text-[var(--ansari-accent)]" />
        <h3 className="font-prose text-[15px] font-semibold">
          Immediate confidential support
        </h3>
      </div>
      <p className="mb-3 text-[13.5px] leading-relaxed text-[var(--ansari-muted-fg)]">
        You are not alone. Alongside speaking with a trusted loved one or local imam, trained
        Muslim-aware counselors are available to listen:
      </p>
      <div className="flex flex-wrap gap-2.5">
        <a
          href="tel:18666273342"
          className="inline-flex items-center gap-2 rounded-xl border border-[var(--ansari-border)] bg-[var(--ansari-card)] px-3.5 py-2 text-[13px] font-medium text-[var(--ansari-strong)] transition-colors hover:border-[var(--ansari-accent)]"
        >
          <Phone className="h-3.5 w-3.5 text-[var(--ansari-accent)]" />
          <span>Naseeha Helpline · 1-866-627-3342</span>
        </a>
        <a
          href="tel:18559526252"
          className="inline-flex items-center gap-2 rounded-xl border border-[var(--ansari-border)] bg-[var(--ansari-card)] px-3.5 py-2 text-[13px] font-medium text-[var(--ansari-strong)] transition-colors hover:border-[var(--ansari-accent)]"
        >
          <Phone className="h-3.5 w-3.5 text-[var(--ansari-accent)]" />
          <span>Amala Youth Hopeline · 1-855-952-6252</span>
        </a>
      </div>
    </div>
  );
}
