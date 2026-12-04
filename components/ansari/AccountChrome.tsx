'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronDown, LogOut, Trash2 } from 'lucide-react';
import { useAnsariAuth } from './FirebaseProvider';

/**
 * Ported from iaser-ai/ansari `components/AccountChrome.tsx`:
 * Plain text on the warm paper in the top-right corner on desktop —
 * no heavy box or pill chrome. Signed out offers "Log in" / "Sign up",
 * both raising Ansari's AuthSheet over the current screen. Signed in
 * shows the reader's name and a quiet way out (plus Delete account).
 */
export function AccountChrome({
  onBeforeLogout,
}: {
  onBeforeLogout?: () => void;
}) {
  const { authReady, isSignedIn, accountName, user, openAuthSheet, logout } =
    useAnsariAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  if (!authReady) {
    return <div className="hidden h-7 w-24 md:block" aria-hidden="true" />;
  }

  return (
    <div
      ref={menuRef}
      className="pointer-events-auto relative hidden items-center gap-[18px] md:flex"
    >
      {isSignedIn ? (
        <>
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            className="inline-flex max-w-[180px] items-center gap-1.5 text-[12.5px] font-medium text-[var(--ansari-muted-fg)] transition-colors hover:text-[var(--ansari-strong)] cursor-pointer"
          >
            <span className="truncate">{accountName}</span>
            <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-70" />
          </button>

          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              onBeforeLogout?.();
              void logout();
            }}
            data-testid="logout-button"
            className="min-h-[28px] text-[12.5px] font-medium text-[var(--ansari-fg)] opacity-80 transition-opacity hover:opacity-100 cursor-pointer"
          >
            Log out
          </button>

          {menuOpen && (
            <div
              role="menu"
              className="absolute top-full right-0 z-40 mt-2 w-56 rounded-2xl border p-2 shadow-xl backdrop-blur-xl"
              style={{
                backgroundColor: 'var(--ansari-card)',
                borderColor: 'var(--ansari-border)',
              }}
            >
              <div className="border-b border-[var(--ansari-border)]/70 px-3 py-2">
                <p className="truncate text-[13px] font-medium text-[var(--ansari-strong)]">
                  {accountName}
                </p>
                {user?.email && (
                  <p className="truncate text-[11.5px] text-[var(--ansari-muted-fg)]">
                    {user.email}
                  </p>
                )}
              </div>

              <div className="mt-1 space-y-0.5">
                <Link
                  href="/delete-account"
                  role="menuitem"
                  onClick={() => setMenuOpen(false)}
                  className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-[12.5px] text-[var(--ansari-destructive)] transition-colors hover:bg-[var(--ansari-surface)]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Delete account</span>
                </Link>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onBeforeLogout?.();
                    void logout();
                  }}
                  className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-[12.5px] text-[var(--ansari-fg)] transition-colors hover:bg-[var(--ansari-surface)] cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5 text-[var(--ansari-muted-fg)]" />
                  <span>Log out</span>
                </button>
              </div>
            </div>
          )}
        </>
      ) : (
        <>
          <button
            type="button"
            onClick={() => openAuthSheet('login')}
            data-testid="login-button"
            className="min-h-[28px] text-[12.5px] font-medium text-[var(--ansari-muted-fg)] opacity-85 transition-opacity hover:opacity-100 cursor-pointer"
          >
            Log in
          </button>
          <button
            type="button"
            onClick={() => openAuthSheet('register')}
            data-testid="signup-button"
            className="min-h-[28px] text-[12.5px] font-medium text-[var(--ansari-strong)] opacity-90 transition-opacity hover:opacity-100 cursor-pointer"
          >
            Sign up
          </button>
        </>
      )}
    </div>
  );
}
