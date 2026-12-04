'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { AnsariMarkBrass } from './AnsariMark';
import { AnswerProse } from './AnswerProse';
import { SourcePanel } from './SourcePanel';
import type { Citation, ShareRecord } from '@/lib/ansari/types';

export function SharedThreadView({ share }: { share: ShareRecord }) {
  const [sourcePanelOpen, setSourcePanelOpen] = useState(false);
  const [panelCitations, setPanelCitations] = useState<Citation[]>([]);
  const [activeMarker, setActiveMarker] = useState<number | null>(null);

  const handleOpenSources = (citations: Citation[], marker?: number) => {
    setPanelCitations(citations);
    setActiveMarker(marker ?? null);
    setSourcePanelOpen(true);
  };

  return (
    <div className="relative flex h-screen w-screen overflow-hidden bg-[var(--ansari-bg)] text-[var(--ansari-fg)]">
      <div
        aria-hidden="true"
        className="ansari-paper-grain pointer-events-none fixed inset-0 z-0"
      />

      <main className="relative z-10 flex min-w-0 flex-1 flex-col overflow-hidden">
        <header
          className="flex shrink-0 items-center justify-between border-b px-5 py-3.5 backdrop-blur-xl"
          style={{
            backgroundColor: 'var(--ansari-panel-wash)',
            borderColor: 'var(--ansari-border)',
          }}
        >
          <div className="flex items-center gap-3">
            <AnsariMarkBrass height={26} />
            <div className="min-w-0">
              <p className="truncate text-[15.5px] font-semibold text-[var(--ansari-strong)]">
                {share.name}
              </p>
              <p className="text-[11.5px] text-[var(--ansari-muted-fg)]">
                Shared Ansari conversation
              </p>
            </div>
          </div>

          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-full bg-[var(--ansari-strong)] px-4 py-2 text-[13px] font-medium text-[var(--ansari-card)] transition-opacity hover:opacity-90"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Ask Ansari</span>
          </Link>
        </header>

        <div className="flex-1 overflow-y-auto px-4 py-8 sm:px-8">
          <div className="mx-auto w-full max-w-[672px] space-y-6">
            {share.messages.map((msg) =>
              msg.role === 'user' ? (
                <div key={msg.id} className="flex justify-end">
                  <div
                    dir="auto"
                    className="max-w-[88%] rounded-[18px] px-4 py-2.5 text-[15px] font-normal leading-[1.6] text-[var(--ansari-strong)]"
                    style={{ backgroundColor: 'var(--ansari-surface)' }}
                  >
                    {msg.content}
                  </div>
                </div>
              ) : (
                <div key={msg.id} className="w-full">
                  <AnswerProse
                    content={msg.content}
                    documents={msg.documents}
                    onOpenSources={handleOpenSources}
                  />
                </div>
              ),
            )}
          </div>
        </div>
      </main>

      <SourcePanel
        open={sourcePanelOpen}
        citations={panelCitations}
        activeMarker={activeMarker}
        onClose={() => setSourcePanelOpen(false)}
      />
    </div>
  );
}
