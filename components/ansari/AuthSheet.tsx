'use client';

import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Cloud, Loader2, LogIn, ShieldCheck, X } from 'lucide-react';
import { AnsariMarkBrass } from './AnsariMark';
import { useAnsariAuth, type AuthMode } from './FirebaseProvider';

/**
 * Ported and adapted from iaser-ai/ansari `components/AuthSheet.tsx`.
 * Raised over whatever the reader is looking at — a centered dialog on
 * desktop and a bottom sheet on phones — wired to Firebase Google Sign-In
 * so conversations and cited sources sync cleanly across devices while
 * keeping Ansari's optional guest experience intact.
 */
export function AuthSheet({
  onSignedIn,
}: {
  onSignedIn?: () => void;
}) {
  const {
    authSheetMode,
    closeAuthSheet,
    setAuthSheetMode,
    signInWithGoogle,
  } = useAnsariAuth();

  const [shown, setShown] = useState<AuthMode>('login');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const open = authSheetMode !== null;

  useEffect(() => {
    if (!authSheetMode) return;
    queueMicrotask(() => {
      setShown(authSheetMode);
      setError(null);
      setSubmitting(false);
    });
  }, [authSheetMode]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        closeAuthSheet();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, submitting, closeAuthSheet]);

  const isRegister = shown === 'register';
  const title = isRegister ? 'Create your account' : 'Welcome back';
  const subtitle = isRegister
    ? 'Keep your questions and their sources with you, across devices.'
    : 'Pick up your questions where you left them.';

  const handleGoogleAuth = async () => {
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      const signedIn = await signInWithGoogle();
      if (signedIn) {
        closeAuthSheet();
        onSignedIn?.();
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Something went wrong. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const switchFace = () => {
    setError(null);
    setAuthSheetMode(isRegister ? 'login' : 'register');
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          {/* Scrim */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={() => {
              if (!submitting) closeAuthSheet();
            }}
            className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
          />

          {/* Sheet / Dialog Card */}
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 18, scale: 0.98 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-10 w-full max-w-[420px] overflow-hidden rounded-t-[28px] border px-6 pt-4 pb-7 shadow-2xl sm:rounded-[24px] sm:pt-6"
            style={{
              backgroundColor: 'var(--ansari-card)',
              borderColor: 'var(--ansari-border)',
            }}
          >
            {/* Mobile grabber */}
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-[var(--ansari-border)] sm:hidden" />

            {/* Header */}
            <div className="relative flex items-start justify-center">
              <div className="flex flex-col items-center gap-2 px-7 text-center">
                <AnsariMarkBrass height={30} />
                <motion.h2
                  key={shown}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.18 }}
                  className="mt-0.5 font-prose text-[23px] leading-[30px] font-medium text-[var(--ansari-strong)]"
                >
                  {title}
                </motion.h2>
                <p className="max-w-[300px] text-[13.5px] leading-[19px] text-[var(--ansari-muted-fg)]">
                  {subtitle}
                </p>
              </div>

              <button
                type="button"
                onClick={closeAuthSheet}
                disabled={submitting}
                aria-label="Close"
                data-testid="auth-close"
                className="absolute top-0 right-0 flex h-[30px] w-[30px] items-center justify-center rounded-full text-[var(--ansari-muted-fg)] transition-opacity hover:opacity-80 cursor-pointer"
                style={{ backgroundColor: 'var(--ansari-lifted)' }}
              >
                <X className="h-[16px] w-[16px]" />
              </button>
            </div>

            {/* Body */}
            <div className="mt-6 flex flex-col gap-3.5">
              {/* Google Provider Button (Firebase Auth) */}
              <button
                type="button"
                onClick={() => void handleGoogleAuth()}
                disabled={submitting}
                data-testid="google-auth-button"
                className="flex min-h-[50px] w-full items-center justify-center gap-2.5 rounded-full border px-5 text-[15.5px] font-medium transition-opacity hover:opacity-90 active:scale-[0.99] disabled:opacity-65 cursor-pointer"
                style={{
                  backgroundColor: 'var(--ansari-strong)',
                  borderColor: 'var(--ansari-strong)',
                  color: 'var(--ansari-card)',
                }}
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-[18px] w-[18px] animate-spin" />
                    <span>Connecting to Google…</span>
                  </>
                ) : (
                  <>
                    <LogIn className="h-[18px] w-[18px]" />
                    <span>
                      {isRegister ? 'Sign up with Google' : 'Continue with Google'}
                    </span>
                  </>
                )}
              </button>

              {error && (
                <p
                  role="alert"
                  className="text-center text-[13.5px] leading-[19px] font-medium text-[var(--ansari-destructive)]"
                >
                  {error}
                </p>
              )}

              {/* Quiet trust details matching Ansari's calm tone */}
              <div
                className="mt-1 space-y-2 rounded-2xl border px-4 py-3 text-[12.5px] leading-[18px] text-[var(--ansari-muted-fg)]"
                style={{
                  backgroundColor: 'var(--ansari-surface)',
                  borderColor: 'var(--ansari-border)',
                }}
              >
                <div className="flex items-start gap-2.5">
                  <Cloud className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--ansari-accent)]" />
                  <span>
                    Syncs your questions, cited sources, and preferences privately to Firebase.
                  </span>
                </div>
                <div className="flex items-start gap-2.5">
                  <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--ansari-accent)]" />
                  <span>
                    Any guest questions on this device will automatically transfer when you sign in.
                  </span>
                </div>
              </div>

              {/* Divider */}
              <div className="my-1 flex items-center gap-3">
                <div className="h-px flex-1 bg-[var(--ansari-border)]" />
                <span className="text-[12px] text-[var(--ansari-muted-fg)]">or</span>
                <div className="h-px flex-1 bg-[var(--ansari-border)]" />
              </div>

              {/* Continue as guest */}
              <button
                type="button"
                onClick={closeAuthSheet}
                disabled={submitting}
                className="min-h-[44px] w-full rounded-xl border text-[14px] font-medium text-[var(--ansari-fg)] transition-colors hover:bg-[var(--ansari-surface)] cursor-pointer"
                style={{ borderColor: 'var(--ansari-border)' }}
              >
                Continue as guest
              </button>

              {/* Toggle between Log in and Sign up faces */}
              <div className="mt-0.5 text-center">
                <button
                  type="button"
                  onClick={switchFace}
                  disabled={submitting}
                  className="py-1.5 text-[14px] text-[var(--ansari-muted-fg)] transition-colors hover:text-[var(--ansari-strong)] cursor-pointer"
                >
                  {isRegister ? (
                    <>
                      Already have an account?{' '}
                      <span className="font-medium text-[var(--ansari-strong)] underline underline-offset-4">
                        Log in
                      </span>
                    </>
                  ) : (
                    <>
                      New to Ansari?{' '}
                      <span className="font-medium text-[var(--ansari-strong)] underline underline-offset-4">
                        Sign up
                      </span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
