'use client';

import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  Copy,
  Gauge,
  KeyRound,
  Loader2,
  LogIn,
  Plus,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { useAnsariAuth } from './FirebaseProvider';
import type { QuotaSnapshot } from '@/lib/ansari/types';

interface AdminCohortCode {
  code: string;
  label: string;
  maxUses: number;
  usedCount: number;
  createdAt: string;
}

interface QuotaModalProps {
  open: boolean;
  language: string;
  quota: QuotaSnapshot | null;
  onClose: () => void;
  onQuotaUpdated: (next: QuotaSnapshot, cohortToken?: string) => void;
  getAuthHeaders: () => Promise<Record<string, string>>;
}

export function QuotaModal({
  open,
  language,
  quota,
  onClose,
  onQuotaUpdated,
  getAuthHeaders,
}: QuotaModalProps) {
  const { isSignedIn, openAuthSheet } = useAnsariAuth();
  const isAr = language === 'Arabic';

  const [inviteCode, setInviteCode] = useState('');
  const [redeeming, setRedeeming] = useState(false);
  const [redeemMsg, setRedeemMsg] = useState<string | null>(null);
  const [redeemError, setRedeemError] = useState<string | null>(null);

  const [adminCodes, setAdminCodes] = useState<AdminCohortCode[]>([]);
  const [newLabel, setNewLabel] = useState('Summer Cohort 2026');
  const [minting, setMinting] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const isAdmin = quota?.tier === 'admin';

  useEffect(() => {
    if (!open || !isAdmin) return;
    let active = true;
    void getAuthHeaders().then(async (headers) => {
      try {
        const res = await fetch('/api/v2/cohort/codes', { headers });
        if (!res.ok) return;
        const data = (await res.json()) as { codes?: AdminCohortCode[] };
        if (active && Array.isArray(data.codes)) {
          setAdminCodes(data.codes);
        }
      } catch {
        // Ignore
      }
    });
    return () => {
      active = false;
    };
  }, [open, isAdmin, getAuthHeaders]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const handleRedeem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteCode.trim() || redeeming) return;
    setRedeeming(true);
    setRedeemError(null);
    setRedeemMsg(null);

    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/v2/cohort/redeem', {
        method: 'POST',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ code: inviteCode.trim() }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        cohortName?: string;
        cohortToken?: string;
        quota?: QuotaSnapshot;
      };
      if (!res.ok || !data.ok || !data.quota) {
        setRedeemError(
          data.error ||
            (isAr
              ? 'تعذّر التحقق من كود الدفعة. تأكد من صحته.'
              : 'Could not verify that invitation code.'),
        );
        return;
      }
      setInviteCode('');
      setRedeemMsg(
        isAr
          ? `تم تفعيل ${data.cohortName || 'حساب دفعة الصيف'} بنجاح.`
          : `${data.cohortName || 'Summer Cohort'} activated successfully.`,
      );
      onQuotaUpdated(data.quota, data.cohortToken);
    } catch {
      setRedeemError(
        isAr ? 'حدث خطأ في الاتصال. حاول مرة أخرى.' : 'Network error. Please try again.',
      );
    } finally {
      setRedeeming(false);
    }
  };

  const handleMintCode = async () => {
    if (minting) return;
    setMinting(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/v2/cohort/codes', {
        method: 'POST',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ label: newLabel.trim() || 'Summer Cohort 2026', maxUses: 50 }),
      });
      if (!res.ok) return;
      const data = (await res.json()) as { codes?: AdminCohortCode[] };
      if (Array.isArray(data.codes)) {
        setAdminCodes(data.codes);
      }
    } finally {
      setMinting(false);
    }
  };

  const handleCopyCode = (code: string) => {
    void navigator.clipboard.writeText(code).catch(() => null);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 1800);
  };

  const dailyPct =
    quota && quota.dailyLimit > 0
      ? Math.min(100, Math.round((quota.dailyUsed / quota.dailyLimit) * 100))
      : 0;
  const tokenPct =
    quota && quota.dailyTokenLimit > 0
      ? Math.min(100, Math.round((quota.dailyTokensUsed / quota.dailyTokenLimit) * 100))
      : 0;

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={isAr ? 'حصة الاستخدام ودفعة الصيف' : 'Usage Quota & Summer Cohort'}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
          />

          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.98 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            dir={isAr ? 'rtl' : 'ltr'}
            className="relative z-10 max-h-[88vh] w-full max-w-[460px] overflow-y-auto rounded-[24px] border p-6 shadow-2xl"
            style={{
              backgroundColor: 'var(--ansari-card)',
              borderColor: 'var(--ansari-border)',
            }}
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div
                  className="flex h-9 w-9 items-center justify-center rounded-xl"
                  style={{ backgroundColor: 'var(--ansari-surface)' }}
                >
                  <Gauge className="h-4 w-4 text-[var(--ansari-accent)]" />
                </div>
                <div>
                  <h2 className="font-prose text-[20px] font-medium text-[var(--ansari-strong)]">
                    {isAr ? 'حصة الحساب والصلاحيات' : 'Account Quota & Tier'}
                  </h2>
                  <p className="text-[12.5px] text-[var(--ansari-muted-fg)]">
                    {quota
                      ? isAr
                        ? quota.tierLabelAr
                        : quota.tierLabel
                      : isAr
                        ? 'جاري التحميل…'
                        : 'Loading quota…'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--ansari-muted-fg)] hover:opacity-80 cursor-pointer"
                style={{ backgroundColor: 'var(--ansari-lifted)' }}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Quota Metrics */}
            {quota && (
              <div
                className="mt-5 space-y-3.5 rounded-2xl border p-4"
                style={{
                  backgroundColor: 'var(--ansari-surface)',
                  borderColor: 'var(--ansari-border)',
                }}
              >
                <div className="flex items-center justify-between text-[13px]">
                  <span className="text-[var(--ansari-muted-fg)]">
                    {isAr ? 'الأسئلة اليومية' : 'Daily questions'}
                  </span>
                  <span className="font-medium text-[var(--ansari-strong)]">
                    {quota.dailyLimit < 0
                      ? isAr
                        ? `${quota.dailyUsed} / غير محدود`
                        : `${quota.dailyUsed} / Unlimited`
                      : `${quota.dailyUsed} / ${quota.dailyLimit}`}
                  </span>
                </div>

                {quota.dailyLimit > 0 && (
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--ansari-border)]">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${dailyPct}%`,
                        backgroundColor:
                          dailyPct >= 90
                            ? 'var(--ansari-destructive)'
                            : 'var(--ansari-accent)',
                      }}
                    />
                  </div>
                )}

                <div className="flex items-center justify-between text-[13px]">
                  <span className="text-[var(--ansari-muted-fg)]">
                    {isAr ? 'استهلاك الرموز اليوم' : 'Tokens used today'}
                  </span>
                  <span className="font-medium text-[var(--ansari-strong)]">
                    {quota.dailyTokenLimit < 0
                      ? `${quota.dailyTokensUsed.toLocaleString()}`
                      : `${quota.dailyTokensUsed.toLocaleString()} / ${quota.dailyTokenLimit.toLocaleString()}`}
                  </span>
                </div>

                {quota.dailyTokenLimit > 0 && (
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--ansari-border)]">
                    <div
                      className="h-full rounded-full bg-[var(--ansari-accent)] transition-all duration-300"
                      style={{ width: `${tokenPct}%` }}
                    />
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2 pt-1 text-[12px] text-[var(--ansari-muted-fg)]">
                  <div>
                    {isAr ? 'حد السرعة:' : 'Burst limit:'}{' '}
                    <strong className="text-[var(--ansari-fg)]">
                      {quota.minuteLimit}/{isAr ? 'د' : 'min'}
                    </strong>
                  </div>
                  <div>
                    {isAr ? 'أدوات البحث:' : 'Research tools:'}{' '}
                    <strong className="text-[var(--ansari-fg)]">
                      {isAr ? `حتى ${quota.maxToolCalls}` : `up to ${quota.maxToolCalls}`}
                    </strong>
                  </div>
                </div>
              </div>
            )}

            {/* Upgrade / Cohort Section */}
            {!isSignedIn ? (
              <div className="mt-5 space-y-3">
                <p className="text-[13.5px] leading-relaxed text-[var(--ansari-muted-fg)]">
                  {isAr
                    ? 'سجّل الدخول بحساب Google لرفع حصتك اليومية إلى 20 سؤالاً، ومزامنة محادثاتك في Firebase، أو تفعيل حصة دفعة الصيف (100 سؤال يومياً).'
                    : 'Sign in with Google to raise your daily allowance to 20 questions, sync threads to Firebase, or unlock Summer Cohort access (100/day).'}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    openAuthSheet('login');
                  }}
                  className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full bg-[var(--ansari-strong)] px-4 text-[14px] font-medium text-[var(--ansari-card)] transition-opacity hover:opacity-90 cursor-pointer"
                >
                  <LogIn className="h-4 w-4" />
                  <span>{isAr ? 'تسجيل الدخول عبر Google' : 'Sign in with Google'}</span>
                </button>
              </div>
            ) : quota?.tier === 'registered' ? (
              <form onSubmit={handleRedeem} className="mt-5 space-y-3">
                <div className="flex items-center gap-2 text-[13.5px] font-medium text-[var(--ansari-strong)]">
                  <Sparkles className="h-4 w-4 text-[var(--ansari-accent)]" />
                  <span>
                    {isAr ? 'تفعيل حصة دفعة الصيف (Summer Cohort)' : 'Activate Summer Cohort'}
                  </span>
                </div>
                <p className="text-[12.5px] leading-relaxed text-[var(--ansari-muted-fg)]">
                  {isAr
                    ? 'أدخل كود التفعيل الخاص ببرنامج الصيف للحصول على 100 سؤال يومياً ووصول كامل لأدوات البحث (حتى 10 أدوات لكل سؤال).'
                    : 'Enter your Summer Cohort invitation code to unlock 100 daily questions and full 10-tool research depth.'}
                </p>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <KeyRound className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ansari-muted-fg)]" />
                    <input
                      type="text"
                      value={inviteCode}
                      onChange={(e) => setInviteCode(e.target.value)}
                      placeholder="SUMMER-XXXXXX"
                      dir="ltr"
                      className="w-full rounded-xl border py-2.5 pr-3 pl-9 text-[13.5px] uppercase text-[var(--ansari-strong)] placeholder:text-[var(--ansari-placeholder)] focus:outline-none"
                      style={{
                        backgroundColor: 'var(--ansari-input-fill)',
                        borderColor: 'var(--ansari-input-rim)',
                      }}
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={redeeming || !inviteCode.trim()}
                    className="inline-flex min-w-[96px] items-center justify-center rounded-xl bg-[var(--ansari-strong)] px-4 text-[13.5px] font-medium text-[var(--ansari-card)] transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer"
                  >
                    {redeeming ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : isAr ? (
                      'تفعيل'
                    ) : (
                      'Activate'
                    )}
                  </button>
                </div>
                {redeemError && (
                  <p role="alert" className="text-[12.5px] text-[var(--ansari-destructive)]">
                    {redeemError}
                  </p>
                )}
                {redeemMsg && (
                  <p className="text-[12.5px] font-medium text-[var(--ansari-accent)]">
                    {redeemMsg}
                  </p>
                )}
              </form>
            ) : quota?.tier === 'cohort' ? (
              <div className="mt-5 flex items-center gap-2.5 rounded-xl border border-[var(--ansari-accent)]/30 bg-[var(--ansari-surface)] px-3.5 py-3 text-[13px] text-[var(--ansari-strong)]">
                <ShieldCheck className="h-4 w-4 shrink-0 text-[var(--ansari-accent)]" />
                <span>
                  {isAr
                    ? `عضوية ${quota.cohortName || 'دفعة الصيف'} مفعّلة على حسابك.`
                    : `${quota.cohortName || 'Summer Cohort'} membership is active on your account.`}
                </span>
              </div>
            ) : null}

            {/* Admin Cohort Code Minting */}
            {isAdmin && (
              <div className="mt-5 space-y-3 border-t border-[var(--ansari-border)] pt-4">
                <div className="flex items-center justify-between">
                  <span className="text-[13px] font-medium text-[var(--ansari-strong)]">
                    {isAr ? 'إنشاء أكواد دفعة الصيف (للمشرف)' : 'Admin · Summer Cohort Codes'}
                  </span>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newLabel}
                    onChange={(e) => setNewLabel(e.target.value)}
                    placeholder="Summer Cohort 2026"
                    className="min-w-0 flex-1 rounded-xl border px-3 py-2 text-[13px] text-[var(--ansari-strong)] focus:outline-none"
                    style={{
                      backgroundColor: 'var(--ansari-input-fill)',
                      borderColor: 'var(--ansari-input-rim)',
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => void handleMintCode()}
                    disabled={minting}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--ansari-strong)] px-3.5 py-2 text-[12.5px] font-medium text-[var(--ansari-card)] transition-opacity hover:opacity-90 disabled:opacity-60 cursor-pointer"
                  >
                    {minting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Plus className="h-3.5 w-3.5" />
                    )}
                    <span>{isAr ? 'إنشاء كود' : 'New code'}</span>
                  </button>
                </div>

                {adminCodes.length > 0 && (
                  <div className="space-y-1.5">
                    {adminCodes.slice(0, 5).map((item) => (
                      <div
                        key={item.code}
                        className="flex items-center justify-between rounded-xl border px-3 py-2 text-[12.5px]"
                        style={{
                          backgroundColor: 'var(--ansari-surface)',
                          borderColor: 'var(--ansari-border)',
                        }}
                      >
                        <div className="min-w-0">
                          <span className="font-mono font-semibold text-[var(--ansari-strong)]">
                            {item.code}
                          </span>
                          <span className="mx-2 text-[var(--ansari-muted-fg)]">·</span>
                          <span className="text-[var(--ansari-muted-fg)]">
                            {item.usedCount}/{item.maxUses}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopyCode(item.code)}
                          className="inline-flex items-center gap-1 text-[12px] text-[var(--ansari-accent)] hover:opacity-80 cursor-pointer"
                        >
                          {copiedCode === item.code ? (
                            <Check className="h-3.5 w-3.5" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          <span>{copiedCode === item.code ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
