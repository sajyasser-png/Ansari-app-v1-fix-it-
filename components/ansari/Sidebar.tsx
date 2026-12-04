'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'motion/react';
import {
  BarChart3,
  Check,
  Gauge,
  Globe,
  Info,
  LogIn,
  LogOut,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Plus,
  Search,
  Settings,
  Sun,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { AnsariMarkBrass } from './AnsariMark';
import { useAnsariAuth } from './FirebaseProvider';
import { PWAInstallButton } from './PWAControls';
import { hijriYear } from '@/lib/ansari/surah-names';
import type { QuotaSnapshot, Thread } from '@/lib/ansari/types';

export const RESPONSE_LANGUAGES = [
  { code: 'auto', label: 'Auto language' },
  { code: 'English', label: 'English' },
  { code: 'Arabic', label: 'العربية' },
  { code: 'French', label: 'Français' },
  { code: 'Turkish', label: 'Türkçe' },
  { code: 'Indonesian', label: 'Bahasa Indonesia' },
  { code: 'Urdu', label: 'اردو' },
  { code: 'Bosnian', label: 'Bosanski' },
] as const;

interface SidebarProps {
  threads: Thread[];
  activeThreadId: string | null;
  collapsed: boolean;
  mobileOpen: boolean;
  dark: boolean;
  language: string;
  quota?: QuotaSnapshot | null;
  onToggleCollapse: () => void;
  onCloseMobile: () => void;
  onNewQuestion: () => void;
  onSelectThread: (id: string) => void;
  onRenameThread: (id: string, newName: string) => void;
  onDeleteThread: (id: string) => void;
  onToggleTheme: () => void;
  onChangeLanguage: (lang: string) => void;
  onOpenAbout: (tab?: 'about' | 'privacy' | 'terms') => void;
  onOpenQuota?: () => void;
  onOpenSettings?: () => void;
}

export function Sidebar({
  threads,
  activeThreadId,
  collapsed,
  mobileOpen,
  dark,
  language,
  quota,
  onToggleCollapse,
  onCloseMobile,
  onNewQuestion,
  onSelectThread,
  onRenameThread,
  onDeleteThread,
  onToggleTheme,
  onChangeLanguage,
  onOpenAbout,
  onOpenQuota,
  onOpenSettings,
}: SidebarProps) {
  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const [currentHijri, setCurrentHijri] = useState<number>(1448);

  useEffect(() => {
    queueMicrotask(() => {
      setCurrentHijri(hijriYear(new Date()));
    });
  }, []);
  const { authReady, isSignedIn, accountName, user, openAuthSheet, logout } =
    useAnsariAuth();

  const filteredThreads = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return threads;
    return threads.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.messages.some((m) => m.content.toLowerCase().includes(q)),
    );
  }, [threads, search]);

  const startEditing = (thread: Thread) => {
    setEditingId(thread.id);
    setEditValue(thread.name);
  };

  const commitEdit = () => {
    if (editingId && editValue.trim()) {
      onRenameThread(editingId, editValue.trim());
    }
    setEditingId(null);
    setEditValue('');
  };

  const railContent = (isCollapsed: boolean, isMobile: boolean) => (
    <div className="flex h-full flex-col justify-between px-3.5 py-5">
      {/* Top: Brand + Collapse + New Question + Search */}
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="mb-5 flex items-center justify-between">
          <button
            type="button"
            onClick={() => {
              onNewQuestion();
              if (isMobile) onCloseMobile();
            }}
            className="flex items-center gap-2.5 rounded-lg focus:outline-none cursor-pointer"
            aria-label="Ansari home"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center">
              <AnsariMarkBrass height={30} />
            </div>
            {!isCollapsed && (
              <span className="font-prose text-[20px] font-semibold tracking-tight text-[var(--ansari-strong)]">
                Ansari
              </span>
            )}
          </button>

          {isMobile ? (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close menu"
              className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--ansari-muted-fg)] hover:bg-[var(--ansari-surface)] hover:text-[var(--ansari-strong)] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onToggleCollapse}
              title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--ansari-muted-fg)] transition-colors hover:bg-[var(--ansari-surface)] hover:text-[var(--ansari-strong)] cursor-pointer"
            >
              {isCollapsed ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </button>
          )}
        </div>

        {/* New Question CTA */}
        <button
          type="button"
          onClick={() => {
            onNewQuestion();
            if (isMobile) onCloseMobile();
          }}
          title="New question"
          className={`mb-3 flex items-center rounded-xl transition-colors hover:bg-[var(--ansari-surface)] cursor-pointer ${
            isCollapsed
              ? 'mx-auto h-10 w-10 justify-center'
              : 'w-full gap-2.5 px-2.5 py-2.5 text-left'
          }`}
        >
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--ansari-strong)] text-[var(--ansari-card)]">
            <Plus className="h-4 w-4" />
          </span>
          {!isCollapsed && (
            <span className="text-[14px] font-medium text-[var(--ansari-strong)]">
              New question
            </span>
          )}
        </button>

        {/* Search Input */}
        {!isCollapsed ? (
          <div className="relative mb-4">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ansari-muted-fg)]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search conversations"
              aria-label="Search conversations"
              className="w-full rounded-xl border py-2 pr-3 pl-8.5 text-[13.5px] text-[var(--ansari-strong)] placeholder:text-[var(--ansari-placeholder)] focus:outline-none"
              style={{
                backgroundColor: 'var(--ansari-input-fill)',
                borderColor: 'var(--ansari-input-rim)',
              }}
            />
          </div>
        ) : (
          <button
            type="button"
            onClick={onToggleCollapse}
            title="Search conversations"
            aria-label="Search conversations"
            className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-xl text-[var(--ansari-muted-fg)] transition-colors hover:bg-[var(--ansari-surface)] hover:text-[var(--ansari-strong)] cursor-pointer"
          >
            <Search className="h-4 w-4" />
          </button>
        )}

        {/* Thread History List */}
        {!isCollapsed && (
          <div className="flex min-h-0 flex-1 flex-col">
            <p className="mb-2 px-2.5 text-[11px] font-medium tracking-[0.08em] uppercase text-[var(--ansari-muted-fg)]">
              {search.trim() ? 'Matching' : 'Recent'}
            </p>
            <div className="flex-1 space-y-0.5 overflow-y-auto pr-0.5">
              {filteredThreads.length === 0 ? (
                <p className="px-2.5 py-4 font-prose text-[13.5px] italic text-[var(--ansari-muted-fg)]">
                  {threads.length === 0
                    ? 'Your questions will appear here.'
                    : 'No matching conversations.'}
                </p>
              ) : (
                filteredThreads.map((thread) => {
                  const isActive = thread.id === activeThreadId;
                  const isEditing = editingId === thread.id;

                  return (
                    <div
                      key={thread.id}
                      className={`group flex items-center justify-between rounded-xl px-2.5 py-2 transition-colors ${
                        isActive
                          ? 'bg-[var(--ansari-surface)] text-[var(--ansari-strong)]'
                          : 'text-[var(--ansari-fg)] hover:bg-[var(--ansari-surface)]/65'
                      }`}
                    >
                      {isEditing ? (
                        <div className="flex min-w-0 flex-1 items-center gap-1">
                          <input
                            type="text"
                            value={editValue}
                            autoFocus
                            onChange={(e) => setEditValue(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') commitEdit();
                              if (e.key === 'Escape') setEditingId(null);
                            }}
                            onBlur={commitEdit}
                            className="min-w-0 flex-1 rounded bg-[var(--ansari-card)] px-1.5 py-0.5 text-[13px] text-[var(--ansari-strong)] focus:outline-none"
                          />
                          <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={commitEdit}
                            aria-label="Save title"
                            className="flex h-6 w-6 items-center justify-center rounded text-[var(--ansari-accent)] cursor-pointer"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              onSelectThread(thread.id);
                              if (isMobile) onCloseMobile();
                            }}
                            className="min-w-0 flex-1 truncate text-left text-[13.5px] leading-snug cursor-pointer"
                            dir="auto"
                          >
                            {thread.name}
                          </button>
                          <div className="ml-1 flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                startEditing(thread);
                              }}
                              aria-label={`Rename ${thread.name}`}
                              title="Rename"
                              className="flex h-6 w-6 items-center justify-center rounded-md text-[var(--ansari-muted-fg)] hover:bg-[var(--ansari-lifted)] hover:text-[var(--ansari-strong)] cursor-pointer"
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onDeleteThread(thread.id);
                              }}
                              aria-label={`Delete ${thread.name}`}
                              title="Delete"
                              className="flex h-6 w-6 items-center justify-center rounded-md text-[var(--ansari-muted-fg)] hover:bg-[var(--ansari-lifted)] hover:text-[var(--ansari-destructive)] cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>

      {/* Colophon Footer */}
      <div className="mt-4 border-t border-[var(--ansari-border)]/70 pt-3.5">
        {isCollapsed ? (
          <div className="flex flex-col items-center gap-2">
            {authReady && (
              <button
                type="button"
                onClick={() => {
                  if (isSignedIn) {
                    onNewQuestion();
                    void logout();
                  } else {
                    openAuthSheet('login');
                  }
                }}
                title={isSignedIn ? `${accountName} · Log out` : 'Log in'}
                aria-label={isSignedIn ? 'Log out' : 'Log in'}
                className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--ansari-muted-fg)] hover:bg-[var(--ansari-surface)] hover:text-[var(--ansari-strong)] cursor-pointer"
              >
                {isSignedIn ? (
                  <UserCheck className="h-4 w-4 text-[var(--ansari-accent)]" />
                ) : (
                  <LogIn className="h-4 w-4" />
                )}
              </button>
            )}
            {onOpenQuota && (
              <button
                type="button"
                onClick={onOpenQuota}
                title={quota ? `${quota.tierLabel} quota` : 'Usage quota'}
                aria-label="Usage quota"
                className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--ansari-muted-fg)] hover:bg-[var(--ansari-surface)] hover:text-[var(--ansari-strong)] cursor-pointer"
              >
                <Gauge className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onToggleTheme}
              title={dark ? 'Light paper' : 'Night paper'}
              aria-label="Toggle theme"
              className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--ansari-muted-fg)] hover:bg-[var(--ansari-surface)] hover:text-[var(--ansari-strong)] cursor-pointer"
            >
              {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              title="Platform Settings"
              aria-label="Platform Settings"
              className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--ansari-muted-fg)] hover:bg-[var(--ansari-surface)] hover:text-[var(--ansari-strong)] cursor-pointer"
            >
              <Settings className="h-4 w-4" />
            </button>
            <Link
              href="/admin/analytics"
              title="Analytics"
              aria-label="Analytics"
              className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--ansari-muted-fg)] hover:bg-[var(--ansari-surface)] hover:text-[var(--ansari-strong)]"
            >
              <BarChart3 className="h-4 w-4" />
            </Link>
            <button
              type="button"
              onClick={() => onOpenAbout('about')}
              title="About Ansari"
              aria-label="About Ansari"
              className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--ansari-muted-fg)] hover:bg-[var(--ansari-surface)] hover:text-[var(--ansari-strong)] cursor-pointer"
            >
              <Info className="h-4 w-4" />
            </button>
            <PWAInstallButton collapsed />
          </div>
        ) : (
          <div className="space-y-2.5 px-1">
            {/* Account Strip (primary entry on phones, synced status on desktop) */}
            {authReady && (
              <div
                className="rounded-xl border px-2.5 py-2"
                style={{
                  backgroundColor: 'var(--ansari-surface)',
                  borderColor: 'var(--ansari-border)',
                }}
              >
                {isSignedIn ? (
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-[12.5px] font-medium text-[var(--ansari-strong)]">
                        {accountName}
                      </p>
                      {user?.email && (
                        <p className="truncate text-[11px] text-[var(--ansari-muted-fg)]">
                          {user.email}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onNewQuestion();
                        if (isMobile) onCloseMobile();
                        void logout();
                      }}
                      title="Log out"
                      aria-label="Log out"
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--ansari-muted-fg)] transition-colors hover:bg-[var(--ansari-lifted)] hover:text-[var(--ansari-strong)] cursor-pointer"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (isMobile) onCloseMobile();
                        openAuthSheet('login');
                      }}
                      className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[var(--ansari-strong)] hover:opacity-80 cursor-pointer"
                    >
                      <LogIn className="h-3.5 w-3.5 text-[var(--ansari-accent)]" />
                      <span>Log in</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (isMobile) onCloseMobile();
                        openAuthSheet('register');
                      }}
                      className="text-[12px] font-medium text-[var(--ansari-muted-fg)] underline underline-offset-4 hover:text-[var(--ansari-strong)] cursor-pointer"
                    >
                      Sign up
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Quiet Quota & Cohort Row */}
            {quota && onOpenQuota && (
              <button
                type="button"
                onClick={() => {
                  if (isMobile) onCloseMobile();
                  onOpenQuota();
                }}
                className="flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-left text-[12px] text-[var(--ansari-muted-fg)] transition-colors hover:bg-[var(--ansari-surface)] hover:text-[var(--ansari-strong)] cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5 truncate">
                  <Gauge className="h-3.5 w-3.5 shrink-0 text-[var(--ansari-accent)]" />
                  <span className="truncate">
                    {language === 'Arabic' ? quota.tierLabelAr : quota.tierLabel}
                  </span>
                </span>
                <span className="shrink-0 font-medium text-[var(--ansari-fg)]">
                  {quota.dailyLimit < 0
                    ? language === 'Arabic'
                      ? 'غير محدود'
                      : 'Unlimited'
                    : `${quota.dailyRemaining}/${quota.dailyLimit}`}
                </span>
              </button>
            )}

            {/* Response Language Selector */}
            <div className="flex items-center gap-2 px-2">
              <Globe className="h-3.5 w-3.5 shrink-0 text-[var(--ansari-muted-fg)]" />
              <select
                value={language}
                onChange={(e) => onChangeLanguage(e.target.value)}
                aria-label="Response language"
                className="w-full rounded-lg border border-[var(--ansari-input-rim)] bg-transparent py-1 pr-2 pl-1.5 text-[12.5px] text-[var(--ansari-fg)] focus:outline-none cursor-pointer"
              >
                {RESPONSE_LANGUAGES.map((l) => (
                  <option
                    key={l.code}
                    value={l.code}
                    style={{ backgroundColor: 'var(--ansari-card)', color: 'var(--ansari-strong)' }}
                  >
                    {l.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center justify-between px-1">
              <button
                type="button"
                onClick={onToggleTheme}
                className="inline-flex items-center gap-2 rounded-lg px-2 py-1.5 text-[12.5px] text-[var(--ansari-muted-fg)] transition-colors hover:bg-[var(--ansari-surface)] hover:text-[var(--ansari-strong)] cursor-pointer"
              >
                {dark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                <span>{dark ? 'Daylight paper' : 'Night mode'}</span>
              </button>

              <button
                type="button"
                onClick={onOpenSettings}
                className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[12.5px] text-[var(--ansari-muted-fg)] transition-colors hover:bg-[var(--ansari-surface)] hover:text-[var(--ansari-strong)] cursor-pointer"
              >
                <Settings className="h-3.5 w-3.5" />
                <span>Settings</span>
              </button>

              <Link
                href="/admin/analytics"
                title="Live analytics"
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[12px] text-[var(--ansari-muted-fg)] transition-colors hover:bg-[var(--ansari-surface)] hover:text-[var(--ansari-strong)]"
              >
                <BarChart3 className="h-3.5 w-3.5" />
                <span>Stats</span>
              </Link>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-2 text-[12px] text-[var(--ansari-muted-fg)]">
              <button
                type="button"
                onClick={() => onOpenAbout('about')}
                className="hover:text-[var(--ansari-strong)] cursor-pointer"
              >
                About
              </button>
              <button
                type="button"
                onClick={() => onOpenAbout('privacy')}
                className="hover:text-[var(--ansari-strong)] cursor-pointer"
              >
                Privacy
              </button>
              <button
                type="button"
                onClick={() => onOpenAbout('terms')}
                className="hover:text-[var(--ansari-strong)] cursor-pointer"
              >
                Terms
              </button>
            </div>

            <PWAInstallButton onAfterClick={() => { if (isMobile) onCloseMobile(); }} />

            <p className="px-2 font-prose text-[11.5px] text-[var(--ansari-hero-ink)]">
              {currentHijri} AH · IASER
            </p>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Rail */}
      <aside
        aria-label="Conversation history"
        className="hidden h-full shrink-0 border-r transition-[width] duration-200 ease-out md:block"
        style={{
          width: collapsed ? 68 : 268,
          backgroundColor: 'var(--ansari-panel-wash)',
          borderColor: 'var(--ansari-border)',
        }}
      >
        {railContent(collapsed, false)}
      </aside>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={onCloseMobile}
              className="fixed inset-0 z-40 bg-black/50 backdrop-blur-[2px] md:hidden"
            />
            <motion.aside
              initial={{ x: -280 }}
              animate={{ x: 0 }}
              exit={{ x: -280 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              aria-label="Mobile menu"
              className="fixed inset-y-0 left-0 z-50 w-[280px] border-r shadow-2xl md:hidden"
              style={{
                backgroundColor: 'var(--ansari-card)',
                borderColor: 'var(--ansari-border)',
              }}
            >
              {railContent(false, true)}
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
