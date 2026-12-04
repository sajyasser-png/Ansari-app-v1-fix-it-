'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Loader2 } from 'lucide-react';
import { AnsariMarkBrass } from './AnsariMark';
import { SharedThreadView } from './SharedThreadView';
import { getFirestoreShare } from '@/lib/firebase/firestore-ansari';
import type { ShareRecord } from '@/lib/ansari/types';

export function FirestoreShareLoader({ shareId }: { shareId: string }) {
  const [share, setShare] = useState<ShareRecord | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    getFirestoreShare(shareId)
      .then((record) => {
        if (active) {
          setShare(record);
          setLoading(false);
        }
      })
      .catch(() => {
        if (active) {
          setShare(null);
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [shareId]);

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--ansari-bg)] px-6 text-center text-[var(--ansari-fg)]">
        <AnsariMarkBrass height={52} className="mb-4" />
        <div className="flex items-center gap-2 text-[14px] text-[var(--ansari-muted-fg)]">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>Opening shared conversation…</span>
        </div>
      </div>
    );
  }

  if (!share) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--ansari-bg)] px-6 text-center text-[var(--ansari-fg)]">
        <AnsariMarkBrass height={56} className="mb-5" />
        <h1 className="font-prose text-[24px] font-semibold text-[var(--ansari-strong)]">
          Shared conversation not found
        </h1>
        <p className="mt-2 max-w-md font-prose text-[15.5px] font-light text-[var(--ansari-muted-fg)]">
          This shared snapshot may have expired or been removed. Start a fresh question with Ansari instead.
        </p>
        <Link
          href="/"
          className="mt-6 rounded-full bg-[var(--ansari-strong)] px-5 py-2.5 text-[14px] font-medium text-[var(--ansari-card)] transition-opacity hover:opacity-90"
        >
          Ask Ansari
        </Link>
      </div>
    );
  }

  return <SharedThreadView share={share} />;
}
