'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Loader2 } from 'lucide-react';
import { AuthPage } from '@/components/ansari/AuthPage';
import { useAnsariAuth } from '@/components/ansari/FirebaseProvider';

type Step = 'start' | 'confirm' | 'deleted';

/**
 * Ported from iaser-ai/ansari `apps/frontend/app/delete-account.tsx`:
 * Explicit two-step account deletion that removes all Firestore conversations,
 * feedback, and user profile data before deleting the Firebase Auth account.
 */
export default function DeleteAccountPage() {
  const { authReady, isSignedIn, accountName, openAuthSheet, deleteAccount } =
    useAnsariAuth();
  const [step, setStep] = useState<Step>('start');
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleConfirmDelete = async () => {
    if (deleting) return;
    setError(null);
    setDeleting(true);
    try {
      await deleteAccount();
      setStep('deleted');
    } catch {
      setError(
        "We couldn't confirm the deletion. If this device has been signed out, your account is gone; otherwise try again.",
      );
    } finally {
      setDeleting(false);
    }
  };

  if (step === 'deleted') {
    return (
      <AuthPage
        title="Your account has been deleted"
        subtitle="Your account and its questions are gone. You can keep using Ansari as a guest."
      >
        <Link
          href="/"
          className="flex min-h-[50px] w-full items-center justify-center rounded-xl bg-[var(--ansari-strong)] text-[15.5px] font-semibold text-[var(--ansari-card)] transition-opacity hover:opacity-90"
        >
          Back to Ansari
        </Link>
      </AuthPage>
    );
  }

  if (!authReady) {
    return (
      <AuthPage
        title="Delete your account"
        subtitle="Checking your account session…"
      >
        <div className="flex justify-center py-6">
          <Loader2 className="h-5 w-5 animate-spin text-[var(--ansari-muted-fg)]" />
        </div>
      </AuthPage>
    );
  }

  if (!isSignedIn) {
    return (
      <AuthPage
        title="Delete your account"
        subtitle="Sign in to the account you want to delete. A guest session has no account to delete."
      >
        <button
          type="button"
          onClick={() => openAuthSheet('login')}
          className="flex min-h-[50px] w-full items-center justify-center rounded-xl bg-[var(--ansari-strong)] text-[15.5px] font-semibold text-[var(--ansari-card)] transition-opacity hover:opacity-90 cursor-pointer"
        >
          Log in
        </button>
      </AuthPage>
    );
  }

  return (
    <AuthPage
      title="Delete your account"
      subtitle={`Signed in as ${accountName}.`}
    >
      <p className="text-center text-[14px] leading-[20px] text-[var(--ansari-fg)]">
        Deleting your account removes it and every question you have asked, with
        its answers. It cannot be undone, and you will be signed out on every
        device.
      </p>

      {error && (
        <p
          role="alert"
          className="text-center text-[13.5px] leading-[19px] font-medium text-[var(--ansari-destructive)]"
        >
          {error}
        </p>
      )}

      {step === 'start' ? (
        <button
          type="button"
          onClick={() => setStep('confirm')}
          className="mt-1 flex min-h-[50px] w-full items-center justify-center rounded-xl bg-[var(--ansari-destructive)] text-[15.5px] font-semibold text-white transition-opacity hover:opacity-90 cursor-pointer"
        >
          Delete my account
        </button>
      ) : (
        <>
          <p className="text-center text-[14px] font-medium text-[var(--ansari-strong)]">
            Are you sure? This is permanent.
          </p>
          <button
            type="button"
            onClick={() => void handleConfirmDelete()}
            disabled={deleting}
            className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--ansari-destructive)] text-[15.5px] font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-70 cursor-pointer"
          >
            {deleting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Deleting account…</span>
              </>
            ) : (
              <span>Yes, delete my account</span>
            )}
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={() => {
              setError(null);
              setStep('start');
            }}
            className="py-2 text-center text-[14px] font-medium text-[var(--ansari-fg)] underline underline-offset-4 cursor-pointer"
          >
            Cancel
          </button>
        </>
      )}
    </AuthPage>
  );
}
