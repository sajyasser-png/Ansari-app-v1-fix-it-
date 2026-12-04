'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Loader2, LogIn } from 'lucide-react';
import { AuthPage } from '@/components/ansari/AuthPage';
import { useAnsariAuth } from '@/components/ansari/FirebaseProvider';

export default function LoginPage() {
  const router = useRouter();
  const { authReady, isSignedIn, signInWithGoogle } = useAnsariAuth();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (authReady && isSignedIn) {
      router.replace('/');
    }
  }, [authReady, isSignedIn, router]);

  const handleSignIn = async () => {
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      const signedIn = await signInWithGoogle();
      if (signedIn) {
        router.replace('/');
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

  return (
    <AuthPage
      title="Welcome back"
      subtitle="Pick up your questions where you left them."
    >
      <button
        type="button"
        onClick={() => void handleSignIn()}
        disabled={submitting}
        className="flex min-h-[50px] w-full items-center justify-center gap-2.5 rounded-full bg-[var(--ansari-strong)] px-5 text-[15.5px] font-medium text-[var(--ansari-card)] transition-opacity hover:opacity-90 disabled:opacity-65 cursor-pointer"
      >
        {submitting ? (
          <>
            <Loader2 className="h-[18px] w-[18px] animate-spin" />
            <span>Connecting to Google…</span>
          </>
        ) : (
          <>
            <LogIn className="h-[18px] w-[18px]" />
            <span>Continue with Google</span>
          </>
        )}
      </button>

      {error && (
        <p
          role="alert"
          className="text-center text-[13.5px] font-medium text-[var(--ansari-destructive)]"
        >
          {error}
        </p>
      )}

      <Link
        href="/"
        className="flex min-h-[46px] w-full items-center justify-center rounded-xl border text-[14px] font-medium text-[var(--ansari-fg)] transition-colors hover:bg-[var(--ansari-surface)]"
        style={{ borderColor: 'var(--ansari-border)' }}
      >
        Continue as guest
      </Link>

      <p className="mt-1 text-center text-[14px] text-[var(--ansari-muted-fg)]">
        New to Ansari?{' '}
        <Link
          href="/register"
          className="font-medium text-[var(--ansari-strong)] underline underline-offset-4"
        >
          Sign up
        </Link>
      </p>
    </AuthPage>
  );
}
