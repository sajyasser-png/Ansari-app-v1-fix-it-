'use client';

import React from 'react';
import Link from 'next/link';
import { ChevronLeft } from 'lucide-react';
import { AnsariMarkBrass } from './AnsariMark';

/**
 * Ported from iaser-ai/ansari `components/AuthPage.tsx`:
 * The sign-in sheet's column set directly on the warm paper as a standalone
 * page for `/login`, `/register`, and `/delete-account`.
 */
export function AuthPage({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <div className="relative flex min-h-screen w-full flex-col bg-[var(--ansari-bg)] text-[var(--ansari-fg)]">
      <div
        aria-hidden="true"
        className="ansari-paper-grain pointer-events-none fixed inset-0 z-0"
      />

      <header className="relative z-10 flex items-center px-5 pt-5 sm:px-8">
        <Link
          href="/"
          aria-label="Back to Ansari"
          className="inline-flex h-[38px] items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium text-[var(--ansari-strong)] backdrop-blur-xl transition-colors hover:bg-[var(--ansari-card)]"
          style={{
            backgroundColor: 'var(--ansari-glass-wash)',
            borderColor: 'var(--ansari-border)',
          }}
        >
          <ChevronLeft className="h-4 w-4" />
          <span>Back to Ansari</span>
        </Link>
      </header>

      <main className="relative z-10 flex flex-1 flex-col items-center justify-center px-5 pt-6 pb-16 sm:px-8">
        <div className="flex w-full max-w-[420px] flex-col gap-6">
          <div className="flex flex-col items-center gap-2 text-center">
            <AnsariMarkBrass height={34} />
            <h1 className="mt-1 font-prose text-[24px] leading-[32px] font-medium text-[var(--ansari-strong)]">
              {title}
            </h1>
            <p className="max-w-[330px] text-[13.5px] leading-[19.5px] text-[var(--ansari-muted-fg)]">
              {subtitle}
            </p>
          </div>

          <div className="flex flex-col gap-3.5">{children}</div>
        </div>
      </main>
    </div>
  );
}
