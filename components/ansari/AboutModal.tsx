'use client';

import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ExternalLink, X } from 'lucide-react';
import { AnsariMarkBrass } from './AnsariMark';

export type AboutTab = 'about' | 'privacy' | 'terms';

const FEATURED_ITEMS = [
  {
    year: '2024',
    month: 'February 2024',
    title: "What I've learned building a real AI assistant",
    venue: 'Medium · Waleed Kadous',
    description:
      'Reflections on the first year of building Ansari: scholarly accuracy, retrieval tooling, and lessons from real users.',
    href: 'https://waleedk.medium.com/what-ive-learned-building-a-real-ai-assistant-5d520b0e6a46',
  },
  {
    year: '2023',
    month: 'December 2023',
    title: 'Ansari: Practical experiences with an LLM-based Islamic Assistant',
    venue: 'IMAN 2023 · International Conference on Islamic Applications in CS',
    description:
      "Ansari's inaugural conference talk detailing its architecture, Sunni source grounding, and early evaluations.",
    href: 'https://www.slideshare.net/slideshow/ansari-practical-experiences-with-an-llmbased-islamic-assistant/264284588',
  },
];

interface AboutModalProps {
  open: boolean;
  tab: AboutTab;
  onTabChange: (tab: AboutTab) => void;
  onClose: () => void;
}

export function AboutModal({ open, tab, onTabChange, onClose }: AboutModalProps) {
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/55 backdrop-blur-xs"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 10 }}
            transition={{ duration: 0.2 }}
            role="dialog"
            aria-modal="true"
            aria-label="About Ansari"
            className="relative z-10 flex max-h-[84vh] w-full max-w-[600px] flex-col overflow-hidden rounded-3xl border shadow-2xl"
            style={{
              backgroundColor: 'var(--ansari-sheet)',
              borderColor: 'var(--ansari-border)',
            }}
          >
            <div className="flex items-center justify-between border-b border-[var(--ansari-border)]/70 px-6 py-4">
              <div className="flex items-center gap-3">
                <AnsariMarkBrass height={24} />
                <div className="flex items-center gap-1">
                  {(['about', 'privacy', 'terms'] as AboutTab[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => onTabChange(t)}
                      className={`rounded-full px-3 py-1 text-[13px] font-medium capitalize transition-colors cursor-pointer ${
                        tab === t
                          ? 'bg-[var(--ansari-strong)] text-[var(--ansari-card)]'
                          : 'text-[var(--ansari-muted-fg)] hover:text-[var(--ansari-strong)]'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--ansari-muted-fg)] hover:bg-[var(--ansari-surface)] hover:text-[var(--ansari-strong)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-6 text-[15px] font-normal leading-[1.68] text-[var(--ansari-fg)]">
              {tab === 'about' && (
                <div className="space-y-4">
                  <h2 className="text-[19px] font-semibold text-[var(--ansari-strong)]">
                    Ansari · Evidence-based Islamic knowledge
                  </h2>
                  <p>
                    Ansari is an open-source Islamic question-answering assistant maintained by{' '}
                    <strong className="font-medium text-[var(--ansari-strong)]">
                      IASER
                    </strong>{' '}
                    (the Islamic Alliance for Safe, Ethical, and Responsible AI).
                  </p>
                  <p>
                    Rather than answering from memory alone, Ansari actively consults primary
                    Islamic sources—the Holy Qur’an, verified Sunni Hadith collections, Qur’anic
                    exegesis (Tafsir Ibn Kathir), and the Encyclopedia of Islamic Jurisprudence
                    (Al-Mawsuah Al-Fiqhiyyah)—and presents clickable illuminated source folios so
                    you can read the original Arabic text and verify every reference yourself.
                  </p>

                  <div className="my-5 flex items-center gap-3 opacity-75">
                    <div className="h-px flex-1 bg-[var(--ansari-accent)] opacity-45" />
                    <span className="font-arabic text-[15px] text-[var(--ansari-accent)]">۝</span>
                    <div className="h-px flex-1 bg-[var(--ansari-accent)] opacity-45" />
                  </div>

                  {/* Talks & Writing Appendix (from apps/frontend/constants/featured.ts) */}
                  <div className="space-y-3">
                    <h3 className="font-ui text-[11.5px] font-semibold uppercase tracking-[0.1em] text-[var(--ansari-muted-fg)]">
                      Talks & Writing
                    </h3>
                    <div className="space-y-2.5">
                      {FEATURED_ITEMS.map((item) => (
                        <a
                          key={item.href}
                          href={item.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="block rounded-2xl border border-[var(--ansari-border)]/80 bg-[var(--ansari-card)] p-3.5 transition-colors hover:border-[var(--ansari-accent)]"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="font-prose text-[15px] font-medium leading-snug text-[var(--ansari-strong)]">
                              {item.title}
                            </p>
                            <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--ansari-muted-fg)]" />
                          </div>
                          <p className="mt-1 font-ui text-[12px] text-[var(--ansari-muted-fg)]">
                            {item.venue} · {item.month}
                          </p>
                          <p className="mt-1.5 text-[13.5px] leading-relaxed text-[var(--ansari-fg)]">
                            {item.description}
                          </p>
                        </a>
                      ))}
                    </div>
                  </div>

                  <div className="pt-2 flex flex-wrap items-center gap-4 font-ui text-[13px]">
                    <a
                      href="https://github.com/iaser-ai/ansari"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 font-medium text-[var(--ansari-strong)] underline decoration-[var(--ansari-border)] underline-offset-4 hover:decoration-[var(--ansari-accent)]"
                    >
                      <span>GitHub Repository</span>
                      <ExternalLink className="h-3.5 w-3.5 text-[var(--ansari-muted-fg)]" />
                    </a>
                    <a
                      href="https://ansari.chat"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 font-medium text-[var(--ansari-strong)] underline decoration-[var(--ansari-border)] underline-offset-4 hover:decoration-[var(--ansari-accent)]"
                    >
                      <span>ansari.chat</span>
                      <ExternalLink className="h-3.5 w-3.5 text-[var(--ansari-muted-fg)]" />
                    </a>
                  </div>

                  <p className="pt-2 text-[13.5px] text-[var(--ansari-muted-fg)]">
                    Ansari is a research and learning aid, not a mufti. For binding personal
                    religious rulings (fatawa), legal matters, or complex family situations,
                    please consult a qualified local scholar.
                  </p>
                </div>
              )}

              {tab === 'privacy' && (
                <div className="space-y-4">
                  <h2 className="text-[22px] font-semibold text-[var(--ansari-strong)]">
                    Privacy
                  </h2>
                  <p>
                    Your conversation history in this workspace is stored locally in your browser
                    so you can pick up where you left off across refreshes, and cleared whenever
                    you delete a thread.
                  </p>
                  <p>
                    Questions are sent server-side to generate answers and look up Qur’an, Hadith,
                    Tafsir, and Fiqh references. Shared conversation links contain only the
                    messages in the specific thread you choose to share.
                  </p>
                </div>
              )}

              {tab === 'terms' && (
                <div className="space-y-4">
                  <h2 className="text-[22px] font-semibold text-[var(--ansari-strong)]">
                    Terms of Use
                  </h2>
                  <p>
                    Ansari is provided free of charge under the MIT open-source license for
                    educational and spiritual benefit.
                  </p>
                  <p>
                    While Ansari retrieves primary texts and cites classical and contemporary
                    Sunni scholarship, automated systems can make mistakes or omit contextual
                    nuance. Always open the cited source folios and verify consequential rulings
                    with a qualified scholar.
                  </p>
                </div>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
