'use client';

import React, { useEffect, useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '@/hooks/usePWAInstall';

export async function clearAllPWACaches(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    if ('caches' in window) {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((key) => window.caches.delete(key)));
    }
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(
        regs.map(async (reg) => {
          reg.active?.postMessage({ type: 'CLEAR_ALL_CACHES' });
          await reg.update().catch(() => null);
        }),
      );
    }
    window.localStorage.setItem('ansari-sw-cache-ver', `manual-${Date.now()}`);
  } catch {
    // Ignore cleanup errors
  }
}

export function PWAInstallButton({
  collapsed = false,
  onAfterClick,
}: {
  collapsed?: boolean;
  onAfterClick?: () => void;
}) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => {
          onAfterClick?.();
          void install();
        }}
        title="Install Ansari App"
        aria-label="Install Ansari App"
        className={
          collapsed
            ? 'flex h-9 w-9 items-center justify-center rounded-full text-[var(--ansari-accent)] hover:bg-[var(--ansari-surface)] cursor-pointer'
            : 'flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--ansari-accent)]/35 bg-[var(--ansari-accent)]/10 px-3 py-2 text-[12.5px] font-medium text-[var(--ansari-strong)] transition-colors hover:bg-[var(--ansari-accent)]/15 cursor-pointer'
        }
      >
        <Download className="h-3.5 w-3.5 shrink-0 text-[var(--ansari-accent)]" />
        {!collapsed && <span>Install App (PWA)</span>}
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          title="Install on iPhone / iPad"
          aria-label="Install on iPhone / iPad"
          className={
            collapsed
              ? 'flex h-9 w-9 items-center justify-center rounded-full text-[var(--ansari-accent)] hover:bg-[var(--ansari-surface)] cursor-pointer'
              : 'flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--ansari-border)] bg-[var(--ansari-surface)] px-3 py-2 text-[12.5px] font-medium text-[var(--ansari-strong)] transition-colors hover:opacity-90 cursor-pointer'
          }
        >
          <Smartphone className="h-3.5 w-3.5 shrink-0 text-[var(--ansari-accent)]" />
          {!collapsed && <span>Install on iOS</span>}
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
            <div
              className="w-full max-w-sm rounded-2xl border p-5 shadow-2xl"
              style={{
                backgroundColor: 'var(--ansari-sheet)',
                borderColor: 'var(--ansari-border)',
              }}
            >
              <div className="flex items-center justify-between">
                <h3 className="font-prose text-[16px] font-semibold text-[var(--ansari-strong)]">
                  Install Ansari on iPhone / iPad
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close"
                  className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--ansari-muted-fg)] hover:bg-[var(--ansari-surface)] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="mt-3 text-[13.5px] leading-relaxed text-[var(--ansari-fg)]">
                1. Tap the <strong>Share</strong> icon in Safari&apos;s toolbar.<br />
                2. Scroll down and tap <strong>Add to Home Screen</strong>.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 w-full rounded-full bg-[var(--ansari-strong)] py-2 text-[13px] font-medium text-[var(--ansari-card)] cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}

export function OfflineIndicator() {
  const [isOnline, setIsOnline] = useState(true);

  useEffect(() => {
    const updateStatus = () => setIsOnline(window.navigator.onLine);
    queueMicrotask(updateStatus);
    window.addEventListener('online', updateStatus);
    window.addEventListener('offline', updateStatus);
    return () => {
      window.removeEventListener('online', updateStatus);
      window.removeEventListener('offline', updateStatus);
    };
  }, []);

  if (isOnline) return null;

  return (
    <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-600 px-3 py-1.5 text-[12px] font-medium text-white shadow-lg">
      <span className="h-2 w-2 animate-pulse rounded-full bg-white" />
      <span>Offline Mode — Cached shell active</span>
    </div>
  );
}
