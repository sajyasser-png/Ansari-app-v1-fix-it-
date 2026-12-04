'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Menu, Share2, Check, RotateCcw, Download } from 'lucide-react';
import { AnsariMarkBrass } from './AnsariMark';
import { Sidebar } from './Sidebar';
import { ChatComposer } from './ChatComposer';
import { ThinkingLine, GeneratingMark } from './ThinkingLine';
import { AnswerProse } from './AnswerProse';
import { SourcePanel } from './SourcePanel';
import { AboutModal, type AboutTab } from './AboutModal';
import { AccountChrome } from './AccountChrome';
import { QuotaModal } from './QuotaModal';
import { SettingsModal } from './SettingsModal';
import { useAnsariAuth } from './FirebaseProvider';
import { SUGGESTED_TOPICS } from '@/lib/ansari/surah-names';
import {
  appendMessageToThread,
  createFirestoreShare,
  createThreadWithMessage,
  deleteFirestoreMessages,
  deleteFirestoreThread,
  ensureUserProfile,
  migrateGuestThreadsToFirestore,
  recordFirestoreFeedback,
  renameFirestoreThread,
  subscribeToThreadMessages,
  subscribeToUserThreads,
  updateUserPreferences,
} from '@/lib/firebase/firestore-ansari';
import type {
  ChatMessage,
  Citation,
  DocumentBlock,
  LiveEvent,
  QuotaSnapshot,
  StreamFrame,
  Thread,
  ToolCallTrace,
} from '@/lib/ansari/types';

const STORAGE_KEY = 'ansari-threads-v1';
const LANG_STORAGE_KEY = 'ansari-language-v1';

const ARABIC_SUGGESTIONS = [
  'كيف أتوضأ بالطريقة الصحيحة؟',
  'ما حكم الاستثمار في العملات الرقمية في الإسلام؟',
  'ما معنى سورة الفاتحة وفضلها؟',
];

let clientIdCounter = 0;
function createClientId(prefix: string): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  clientIdCounter += 1;
  return `${prefix}_${clientIdCounter}`;
}

function loadStoredThreads(): Thread[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Thread[]) : [];
  } catch {
    return [];
  }
}

function saveStoredThreads(threads: Thread[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(threads.slice(0, 50)));
  } catch {
    // Storage quota exceeded
  }
}

function clearStoredThreads(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export function AnsariApp() {
  const { user, profile, setProfile, authReady, isSignedIn, openAuthSheet } = useAnsariAuth();
  const uid = user?.emailVerified ? user.uid : null;
  const profileReady = Boolean(uid && profile?.uid === uid);

  const [threads, setThreads] = useState<Thread[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [dark, setDark] = useState(false);
  const [language, setLanguage] = useState<string>('auto');

  const [streamingThreadId, setStreamingThreadId] = useState<string | null>(null);
  const [streamingText, setStreamingText] = useState('');
  const [streamingThought, setStreamingThought] = useState('');
  const [streamingStatus, setStreamingStatus] = useState('');
  const [streamingStatusAr, setStreamingStatusAr] = useState('');
  const [streamingPromptHint, setStreamingPromptHint] = useState('');
  const [streamingEvents, setStreamingEvents] = useState<LiveEvent[]>([]);
  const [streamingTrace, setStreamingTrace] = useState<ToolCallTrace[]>([]);
  const [streamingDocs, setStreamingDocs] = useState<DocumentBlock[]>([]);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [quotaExceeded, setQuotaExceeded] = useState(false);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);

  const [apiKey, setApiKey] = useState('');
  const [selectedModel, setSelectedModel] = useState('gemini-4-hydrogen');
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [sourcePanelOpen, setSourcePanelOpen] = useState(false);
  const [panelCitations, setPanelCitations] = useState<Citation[]>([]);
  const [activeMarker, setActiveMarker] = useState<number | null>(null);

  const [aboutOpen, setAboutOpen] = useState(false);
  const [aboutTab, setAboutTab] = useState<AboutTab>('about');
  const [quotaOpen, setQuotaOpen] = useState(false);
  const [quota, setQuota] = useState<QuotaSnapshot | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [shareCopied, setShareCopied] = useState(false);
  const [selectedTopicIdx, setSelectedTopicIdx] = useState(0);

  const abortRef = useRef<AbortController | null>(null);
  const scrollBottomRef = useRef<HTMLDivElement | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevUidRef = useRef<string | null>(null);
  const migratedUidsRef = useRef<Set<string>>(new Set());
  const guestSessionIdRef = useRef<string>('');
  const cohortTokenRef = useRef<string | null>(null);

  const getAuthHeaders = useCallback(async (): Promise<Record<string, string>> => {
    const headers: Record<string, string> = {};
    if (user) {
      try {
        const idToken = await user.getIdToken();
        if (idToken) {
          headers.Authorization = `Bearer ${idToken}`;
        }
      } catch {
        // Proceed without Bearer token if token fetch fails
      }
      if (cohortTokenRef.current) {
        headers['X-Ansari-Cohort-Token'] = cohortTokenRef.current;
      }
    } else {
      if (!guestSessionIdRef.current) {
        guestSessionIdRef.current = createClientId('guest');
      }
      headers['X-Ansari-Guest-Id'] = guestSessionIdRef.current;
    }
    const cleanKey = apiKey.replace(/[^\x20-\x7E]/g, '').trim();
    if (cleanKey) {
      headers['X-Ansari-Gemini-Key'] = cleanKey;
    }
    const cleanModel = selectedModel.replace(/[^\x20-\x7E]/g, '').trim();
    if (cleanModel) {
      headers['X-Ansari-Model'] = cleanModel;
    }
    return headers;
  }, [user, apiKey, selectedModel]);

  const showToast = useCallback((message: string) => {
    setToastMsg(message);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMsg(null), 2600);
  }, []);

  // Load live RBAC quota snapshot whenever auth readiness or signed-in UID changes
  useEffect(() => {
    if (!authReady) return;
    if (!uid) {
      cohortTokenRef.current = null;
    }
    let active = true;
    void getAuthHeaders()
      .then((headers) => fetch('/api/v2/quota', { headers, cache: 'no-store' }))
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { quota?: QuotaSnapshot } | null) => {
        if (active && data?.quota) {
          setQuota(data.quota);
        }
      })
      .catch(() => null);
    return () => {
      active = false;
    };
  }, [authReady, uid, getAuthHeaders]);

  // Hydrate theme + language + guest localStorage threads on mount
  useEffect(() => {
    const isDark = document.documentElement.classList.contains('dark');
    const stored = loadStoredThreads();
    let savedLang = 'auto';
    let savedApiKey = '';
    let savedModel = 'gemini-4-hydrogen';
    try {
      savedLang = window.localStorage.getItem(LANG_STORAGE_KEY) || 'auto';
      savedApiKey = window.localStorage.getItem('ansari-apikey-v1') || '';
      savedModel = window.localStorage.getItem('ansari-model-v1') || 'gemini-4-hydrogen';
    } catch {
      savedLang = 'auto';
    }
    queueMicrotask(() => {
      setDark(isDark);
      setLanguage(savedLang);
      setApiKey(savedApiKey);
      setSelectedModel(savedModel);
      if (stored.length > 0) {
        setThreads(stored);
      }
      setHydrated(true);
    });
  }, []);

  // Apply persisted user preferences when Firebase profile loads
  const profileLang = profile?.preferredLanguage;
  const profileTheme = profile?.theme;
  useEffect(() => {
    if (!profileLang && !profileTheme) return;
    queueMicrotask(() => {
      if (profileLang) {
        setLanguage(profileLang);
        try {
          window.localStorage.setItem(LANG_STORAGE_KEY, profileLang);
        } catch {
          // Ignore
        }
      }
      if (profileTheme) {
        const nextDark = profileTheme === 'dark';
        setDark(nextDark);
        document.documentElement.classList.toggle('dark', nextDark);
        try {
          window.localStorage.setItem('ansari-theme', profileTheme);
        } catch {
          // Ignore
        }
      }
    });
  }, [profileLang, profileTheme]);

  // Persist guest threads to localStorage ONLY when signed out
  useEffect(() => {
    if (!hydrated || !authReady || isSignedIn) return;
    saveStoredThreads(threads);
  }, [threads, hydrated, authReady, isSignedIn]);

  // Real-time Firestore thread list subscription when signed in
  useEffect(() => {
    if (!authReady) return;

    if (!uid) {
      // Transitioning from signed-in back to guest: reload local guest threads cleanly
      if (prevUidRef.current !== null) {
        prevUidRef.current = null;
        const guestThreads = loadStoredThreads();
        queueMicrotask(() => {
          setActiveThreadId(null);
          setSourcePanelOpen(false);
          setThreads(guestThreads);
        });
      }
      return;
    }

    prevUidRef.current = uid;

    const unsubscribe = subscribeToUserThreads(
      uid,
      (remoteMeta) => {
        setThreads((prev) => {
          const prevById = new Map(prev.map((t) => [t.id, t]));
          return remoteMeta.map((meta) => {
            const existing = prevById.get(meta.id);
            return {
              id: meta.id,
              name: meta.name,
              createdAt: meta.createdAt,
              updatedAt: meta.updatedAt,
              messages: existing?.messages ?? [],
            };
          });
        });
      },
      (err) => {
        console.error('Firestore threads subscription error:', err);
      },
    );

    return () => unsubscribe();
  }, [authReady, uid]);

  // Migrate local guest threads ONLY after /users/{uid} profile doc exists in Firestore
  useEffect(() => {
    if (!authReady || !uid || !profileReady) return;
    if (migratedUidsRef.current.has(uid)) return;

    migratedUidsRef.current.add(uid);
    const localGuestThreads = loadStoredThreads();
    if (localGuestThreads.length === 0) return;

    let active = true;
    void migrateGuestThreadsToFirestore(uid, localGuestThreads)
      .then((count) => {
        clearStoredThreads();
        if (active && count > 0) {
          showToast(
            count === 1
              ? 'Synced 1 guest conversation to your account.'
              : `Synced ${count} guest conversations to your account.`,
          );
        }
      })
      .catch((err) => {
        // Allow retry if transient error occurred before migration completed
        migratedUidsRef.current.delete(uid);
        console.error('Guest thread migration failed:', err);
      });

    return () => {
      active = false;
    };
  }, [authReady, uid, profileReady, showToast]);

  // Real-time Firestore messages subscription for the currently open thread
  useEffect(() => {
    if (!authReady || !uid || !activeThreadId) return;

    const unsubscribe = subscribeToThreadMessages(
      uid,
      activeThreadId,
      (remoteMessages) => {
        setThreads((prev) =>
          prev.map((t) =>
            t.id === activeThreadId
              ? {
                  ...t,
                  messages: remoteMessages,
                }
              : t,
          ),
        );
      },
      (err) => {
        console.error('Firestore messages subscription error:', err);
      },
    );

    return () => unsubscribe();
  }, [authReady, uid, activeThreadId]);

  const activeThread = threads.find((t) => t.id === activeThreadId) ?? null;
  const isStreamingActive =
    streamingThreadId !== null && streamingThreadId === activeThreadId;

  useEffect(() => {
    if (
      activeThreadId &&
      (streamingText ||
        streamingThought ||
        streamingTrace.length > 0 ||
        streamingEvents.length > 0 ||
        activeThread?.messages.length)
    ) {
      scrollBottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [
    activeThreadId,
    activeThread?.messages.length,
    streamingText,
    streamingThought,
    streamingTrace.length,
    streamingEvents.length,
  ]);

  // Desktop keyboard shortcuts: Escape closes overlays, Cmd/Ctrl+B toggles rail, Cmd/Ctrl+K starts new question
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (aboutOpen) setAboutOpen(false);
        else if (sourcePanelOpen) setSourcePanelOpen(false);
        else if (mobileMenuOpen) setMobileMenuOpen(false);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setSidebarCollapsed((c) => !c);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        abortRef.current?.abort();
        setStreamingThreadId(null);
        setStreamingText('');
        setStreamingThought('');
        setStreamingStatus('');
        setStreamingStatusAr('');
        setStreamingPromptHint('');
        setStreamingEvents([]);
        setStreamingTrace([]);
        setStreamingDocs([]);
        setStreamError(null);
        setLastFailedPrompt(null);
        setActiveThreadId(null);
        setSourcePanelOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [aboutOpen, sourcePanelOpen, mobileMenuOpen]);

  const handleToggleTheme = () => {
    const next = !dark;
    const nextTheme = next ? 'dark' : 'light';
    setDark(next);
    document.documentElement.classList.toggle('dark', next);
    try {
      window.localStorage.setItem('ansari-theme', nextTheme);
    } catch {
      // Ignore
    }
    if (uid) {
      void updateUserPreferences(uid, { theme: nextTheme }).catch(() => null);
    }
  };

  const handleChangeLanguage = (lang: string) => {
    setLanguage(lang);
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {
      // Ignore
    }
    if (uid) {
      void updateUserPreferences(uid, { preferredLanguage: lang }).catch(() => null);
    }
    showToast(lang === 'auto' ? 'Language set to Auto' : `Response language: ${lang}`);
  };

  const handleApiKeyChange = (key: string) => {
    setApiKey(key);
    try {
      if (key.trim()) {
        window.localStorage.setItem('ansari-apikey-v1', key.trim());
      } else {
        window.localStorage.removeItem('ansari-apikey-v1');
      }
    } catch {}
    showToast(key.trim() ? 'Custom Gemini API key active' : 'Returned to default public mode');
  };

  const handleModelChange = (model: string) => {
    setSelectedModel(model);
    try {
      window.localStorage.setItem('ansari-model-v1', model);
    } catch {}
    showToast(`Active model switched to ${model}`);
  };

  const handleNewQuestion = () => {
    abortRef.current?.abort();
    setStreamingThreadId(null);
    setStreamingText('');
    setStreamingThought('');
    setStreamingStatus('');
    setStreamingStatusAr('');
    setStreamingPromptHint('');
    setStreamingEvents([]);
    setStreamingTrace([]);
    setStreamingDocs([]);
    setStreamError(null);
    setLastFailedPrompt(null);
    setActiveThreadId(null);
    setSourcePanelOpen(false);
  };

  const handleSelectThread = (id: string) => {
    if (id === activeThreadId) return;
    abortRef.current?.abort();
    setStreamingThreadId(null);
    setStreamingText('');
    setStreamingThought('');
    setStreamingStatus('');
    setStreamingStatusAr('');
    setStreamingPromptHint('');
    setStreamingEvents([]);
    setStreamingTrace([]);
    setStreamingDocs([]);
    setStreamError(null);
    setLastFailedPrompt(null);
    setActiveThreadId(id);
    setSourcePanelOpen(false);
  };

  const handleRenameThread = async (id: string, newName: string) => {
    setThreads((prev) => prev.map((t) => (t.id === id ? { ...t, name: newName } : t)));
    if (uid) {
      void renameFirestoreThread(uid, id, newName).catch((err) => {
        console.error('Failed to rename thread in Firestore:', err);
      });
    }
    try {
      await fetch(`/api/v2/threads/${id}/name`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newName }),
      });
    } catch {
      // Ignore network error
    }
  };

  const handleDeleteThread = async (id: string) => {
    setThreads((prev) => prev.filter((t) => t.id !== id));
    if (activeThreadId === id) {
      setActiveThreadId(null);
      setSourcePanelOpen(false);
    }
    if (uid) {
      void deleteFirestoreThread(uid, id).catch((err) => {
        console.error('Failed to delete thread in Firestore:', err);
      });
    }
    try {
      await fetch(`/api/v2/threads/${id}`, { method: 'DELETE' });
    } catch {
      // Ignore server cleanup error
    }
  };

  const handleStopStream = () => {
    abortRef.current?.abort();
  };

  const runChatRequest = async (
    threadId: string,
    promptText: string,
    priorHistory: Array<{ role: 'user' | 'assistant'; content: string }>,
    assistantSequence: number,
    waitBeforeAssistantPersist?: Promise<void>,
  ) => {
    const controller = new AbortController();
    abortRef.current = controller;
    setStreamingThreadId(threadId);
    setStreamingText('');
    setStreamingThought('');
    setStreamingPromptHint(promptText);
    setStreamingStatus('Sending request & opening live SSE stream…');
    setStreamingStatusAr('جاري إرسال الطلب وفتح البث المباشر…');
    setStreamingEvents([
      {
        id: 'client-enter',
        kind: 'status',
        label: 'Opening live SSE connection…',
        labelAr: 'جاري فتح اتصال البث المباشر…',
        status: 'running',
        ts: 0,
      },
    ]);
    setStreamingTrace([]);
    setStreamingDocs([]);
    setStreamError(null);
    setQuotaExceeded(false);
    setLastFailedPrompt(null);

    let accText = '';
    let accThought = '';
    let accDocs: DocumentBlock[] = [];
    let accTrace: ToolCallTrace[] = [];
    let serverMsgId = createClientId('asst');
    let autoTitle: string | undefined;

    try {
      const authHeaders = await getAuthHeaders();
      const res = await fetch(`/api/v2/threads/${threadId}/chat`, {
        method: 'POST',
        headers: {
          ...authHeaders,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message: promptText,
          language,
          history: priorHistory,
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as {
          error?: string;
          code?: string;
          quota?: QuotaSnapshot;
        };
        if (errBody.quota) {
          setQuota(errBody.quota);
        }
        if (res.status === 429 || errBody.code === 'QUOTA_EXCEEDED') {
          setQuotaExceeded(true);
        }
        throw new Error(
          typeof errBody.error === 'string'
            ? errBody.error
            : `Request failed with status ${res.status}`,
        );
      }

      const reader = res.body?.getReader();
      if (!reader) {
        throw new Error('Streaming response body unavailable');
      }

      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith('data:')) continue;
          const payload = line.slice(5).trim();
          if (!payload) continue;

          let frame: StreamFrame;
          try {
            frame = JSON.parse(payload) as StreamFrame;
          } catch {
            continue;
          }

          if (frame.type === 'status') {
            setStreamingStatus(frame.message);
            setStreamingStatusAr(frame.messageAr);
            setStreamingEvents((prev) => [
              ...prev,
              {
                id: `st_${frame.phase}_${frame.ts}`,
                kind: 'status',
                label: frame.message,
                labelAr: frame.messageAr,
                status: 'running',
                ts: frame.ts,
              },
            ]);
          } else if (frame.type === 'thought') {
            accThought += frame.content;
            setStreamingThought(accThought);
          } else if (frame.type === 'web_search') {
            const count = frame.sources?.length;
            const queries = frame.queries.length > 0 ? frame.queries : ['Live Google Search'];
            const existingQueries = new Set(
              accTrace.filter((t) => t.tool === 'google_search').map((t) => t.query),
            );
            const added: ToolCallTrace[] = queries
              .filter((q) => !existingQueries.has(q))
              .map((q) => ({
                id: createClientId('gsearch'),
                tool: 'google_search',
                query: q,
                status: 'done',
                resultCount: count,
              }));
            if (added.length > 0) {
              accTrace = [...accTrace, ...added];
              setStreamingTrace(accTrace);
            }
          } else if (frame.type === 'tool_call') {
            accTrace = [
              ...accTrace,
              {
                id: frame.id,
                tool: frame.tool,
                query: frame.query,
                status: 'searching',
              },
            ];
            setStreamingTrace(accTrace);
          } else if (frame.type === 'tool_result') {
            accTrace = accTrace.map((t) =>
              t.id === frame.id
                ? {
                    ...t,
                    status: frame.ok ? 'done' : 'error',
                    resultCount: frame.resultCount,
                    durationMs: frame.durationMs,
                  }
                : t,
            );
            setStreamingTrace(accTrace);
          } else if (frame.type === 'documents') {
            accDocs = frame.documents;
            setStreamingDocs(accDocs);
          } else if (frame.type === 'text') {
            accText += frame.content;
            setStreamingText(accText);
          } else if (frame.type === 'title') {
            autoTitle = frame.title;
            const newTitle = frame.title;
            setThreads((prev) =>
              prev.map((t) => (t.id === threadId ? { ...t, name: newTitle } : t)),
            );
          } else if (frame.type === 'message_id') {
            serverMsgId = frame.id;
          } else if (frame.type === 'quota') {
            setQuota(frame.quota);
          } else if (frame.type === 'error') {
            setStreamError(frame.message);
            setLastFailedPrompt(promptText);
          }
        }
      }

      if (accText.trim().length > 0) {
        const assistantMsg: ChatMessage = {
          id: serverMsgId,
          role: 'assistant',
          content: accText.trim(),
          createdAt: new Date().toISOString(),
          documents: accDocs,
          trace: accTrace,
          thoughts: accThought.trim() || undefined,
          feedback: null,
        };
        setThreads((prev) =>
          prev.map((t) =>
            t.id === threadId
              ? {
                  ...t,
                  name: autoTitle || t.name,
                  updatedAt: assistantMsg.createdAt,
                  messages: [...t.messages, assistantMsg],
                }
              : t,
          ),
        );
        if (uid) {
          if (waitBeforeAssistantPersist) {
            await waitBeforeAssistantPersist.catch(() => null);
          }
          await appendMessageToThread(
            uid,
            threadId,
            assistantMsg,
            assistantSequence,
            assistantSequence + 1,
            autoTitle,
          );
        }
      }
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        if (accText.trim().length > 0) {
          const partialMsg: ChatMessage = {
            id: serverMsgId,
            role: 'assistant',
            content: accText.trim(),
            createdAt: new Date().toISOString(),
            documents: accDocs,
            trace: accTrace,
            thoughts: accThought.trim() || undefined,
            feedback: null,
          };
          setThreads((prev) =>
            prev.map((t) =>
              t.id === threadId
                ? { ...t, messages: [...t.messages, partialMsg] }
                : t,
            ),
          );
          if (uid) {
            if (waitBeforeAssistantPersist) {
              await waitBeforeAssistantPersist.catch(() => null);
            }
            void appendMessageToThread(
              uid,
              threadId,
              partialMsg,
              assistantSequence,
              assistantSequence + 1,
              autoTitle,
            ).catch(() => null);
          }
        }
      } else {
        setStreamError(
          err instanceof Error
            ? err.message
            : 'Unable to reach Ansari right now. Please try again.',
        );
        setLastFailedPrompt(promptText);
      }
    } finally {
      setStreamingThreadId(null);
      setStreamingText('');
      setStreamingThought('');
      setStreamingStatus('');
      setStreamingStatusAr('');
      setStreamingPromptHint('');
      setStreamingEvents([]);
      setStreamingTrace([]);
      setStreamingDocs([]);
      abortRef.current = null;
    }
  };

  const handleSendMessage = async (question: string) => {
    const trimmed = question.trim();
    if (!trimmed) return;

    setSourcePanelOpen(false);

    let threadId = activeThreadId;
    let priorHistory: Array<{ role: 'user' | 'assistant'; content: string }> = [];
    let isNewThread = false;
    let provisionalName =
      trimmed.length > 52 ? `${trimmed.slice(0, 52).trim()}…` : trimmed;

    if (!threadId) {
      isNewThread = true;
      const newId = createClientId('thread');
      const now = new Date().toISOString();
      const newThread: Thread = {
        id: newId,
        name: provisionalName,
        createdAt: now,
        updatedAt: now,
        messages: [],
      };
      setThreads((prev) => [newThread, ...prev]);
      setActiveThreadId(newId);
      threadId = newId;
    } else {
      const existing = threads.find((t) => t.id === threadId);
      if (existing) {
        provisionalName = existing.name;
        priorHistory = existing.messages.map((m) => ({
          role: m.role,
          content: m.content,
        }));
      }
    }

    const userMsg: ChatMessage = {
      id: createClientId('user'),
      role: 'user',
      content: trimmed,
      createdAt: new Date().toISOString(),
    };

    const userSequence = priorHistory.length;

    setThreads((prev) =>
      prev.map((t) =>
        t.id === threadId
          ? {
              ...t,
              updatedAt: userMsg.createdAt,
              messages: [...t.messages, userMsg],
            }
          : t,
      ),
    );

    // Persist user message to Firestore concurrently WITHOUT blocking SSE opening on Enter
    let persistUserPromise: Promise<void> | undefined;
    if (uid) {
      const targetThreadId = threadId;
      persistUserPromise = (async () => {
        try {
          if (!profileReady && user) {
            const synced = await ensureUserProfile(user, {
              preferredLanguage: language,
              theme: dark ? 'dark' : 'light',
            });
            setProfile(synced);
          }
          if (isNewThread) {
            await createThreadWithMessage(uid, targetThreadId, provisionalName, userMsg);
          } else {
            await appendMessageToThread(
              uid,
              targetThreadId,
              userMsg,
              userSequence,
              userSequence + 1,
            );
          }
        } catch (err) {
          console.error('Failed to persist user message to Firestore:', err);
        }
      })();
    }

    await runChatRequest(
      threadId,
      trimmed,
      priorHistory,
      userSequence + 1,
      persistUserPromise,
    );
  };

  const handleRetryFailed = async () => {
    if (!activeThread || !lastFailedPrompt) return;
    const prior = activeThread.messages
      .slice(0, -1)
      .map((m) => ({ role: m.role, content: m.content }));
    await runChatRequest(
      activeThread.id,
      lastFailedPrompt,
      prior,
      activeThread.messages.length,
    );
  };

  const handleRegenerateMessage = async (assistantMessageId: string) => {
    if (!activeThread || isStreamingActive) return;
    const idx = activeThread.messages.findIndex((m) => m.id === assistantMessageId);
    if (idx <= 0) return;
    const precedingUser = activeThread.messages[idx - 1];
    if (!precedingUser || precedingUser.role !== 'user') return;

    const trimmedMessages = activeThread.messages.slice(0, idx);
    const removedIds = activeThread.messages.slice(idx).map((m) => m.id);
    const prior = trimmedMessages
      .slice(0, -1)
      .map((m) => ({ role: m.role, content: m.content }));

    setThreads((prev) =>
      prev.map((t) =>
        t.id === activeThread.id ? { ...t, messages: trimmedMessages } : t,
      ),
    );

    if (uid && removedIds.length > 0) {
      void deleteFirestoreMessages(
        uid,
        activeThread.id,
        removedIds,
        trimmedMessages.length,
        precedingUser.content,
      ).catch((err) => {
        console.error('Failed to remove replaced messages in Firestore:', err);
      });
    }

    await runChatRequest(
      activeThread.id,
      precedingUser.content,
      prior,
      trimmedMessages.length,
    );
  };

  const handleOpenSources = (citations: Citation[], marker?: number) => {
    setPanelCitations(citations);
    setActiveMarker(marker ?? null);
    setSourcePanelOpen(true);
  };

  const handleFeedback = async (messageId: string, vote: 'up' | 'down') => {
    setThreads((prev) =>
      prev.map((t) => ({
        ...t,
        messages: t.messages.map((m) =>
          m.id === messageId ? { ...m, feedback: vote } : m,
        ),
      })),
    );
    showToast(vote === 'up' ? 'Thank you for your feedback.' : 'Feedback recorded — thank you.');

    if (uid && activeThreadId) {
      void recordFirestoreFeedback(uid, activeThreadId, messageId, vote).catch((err) => {
        console.error('Failed to persist feedback in Firestore:', err);
      });
    }

    try {
      await fetch('/api/v2/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messageId, vote }),
      });
    } catch {
      // Ignore network errors
    }
  };

  const handleShareThread = async () => {
    if (!activeThread || activeThread.messages.length === 0) return;
    try {
      let shareUrl: string;
      if (uid) {
        const shareId = createClientId('share');
        const savedId = await createFirestoreShare(uid, shareId, activeThread);
        shareUrl = `${window.location.origin}/share/${savedId}`;
      } else {
        const res = await fetch(`/api/v2/threads/${activeThread.id}/share`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ thread: activeThread }),
        });
        if (!res.ok) throw new Error('Share failed');
        const data = (await res.json()) as { shareId: string; url: string };
        shareUrl = `${window.location.origin}${data.url}`;
      }
      await navigator.clipboard.writeText(shareUrl).catch(() => null);
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 2000);
      showToast('Share link copied to clipboard.');
    } catch {
      showToast('Could not create share link right now.');
    }
  };

  const handleExportMarkdown = () => {
    if (!activeThread || activeThread.messages.length === 0) return;
    const lines: string[] = [
      `# ${activeThread.name}`,
      '',
      `_Exported from Ansari · ${new Date().toLocaleDateString()}_`,
      '',
    ];
    for (const m of activeThread.messages) {
      lines.push(m.role === 'user' ? `## Question\n\n${m.content}` : `## Ansari\n\n${m.content}`);
      lines.push('');
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeName =
      activeThread.name.replace(/[^a-zA-Z0-9\u0600-\u06FF]+/g, '-').slice(0, 48) ||
      'ansari-notes';
    a.href = url;
    a.download = `${safeName}.md`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Conversation exported as Markdown.');
  };

  const isArabicSelected = language === 'Arabic';
  const activeTopic = SUGGESTED_TOPICS[selectedTopicIdx] ?? SUGGESTED_TOPICS[0];
  const desktopSuggestions = isArabicSelected
    ? ARABIC_SUGGESTIONS
    : activeTopic.questions;
  const allSuggestions = isArabicSelected
    ? ARABIC_SUGGESTIONS
    : SUGGESTED_TOPICS.flatMap((t) => t.questions);

  return (
    <div className="relative flex h-screen w-screen overflow-hidden bg-[var(--ansari-bg)] text-[var(--ansari-fg)]">
      {/* Subtle paper grain overlay */}
      <div
        aria-hidden="true"
        className="ansari-paper-grain pointer-events-none fixed inset-0 z-0"
      />

      {/* Left Navigation Rail */}
      <div className="relative z-20 flex h-full shrink-0">
        <Sidebar
          threads={threads}
          activeThreadId={activeThreadId}
          collapsed={sidebarCollapsed}
          mobileOpen={mobileMenuOpen}
          dark={dark}
          language={language}
          quota={quota}
          onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
          onCloseMobile={() => setMobileMenuOpen(false)}
          onNewQuestion={handleNewQuestion}
          onSelectThread={handleSelectThread}
          onRenameThread={handleRenameThread}
          onDeleteThread={handleDeleteThread}
          onToggleTheme={handleToggleTheme}
          onChangeLanguage={handleChangeLanguage}
          onOpenAbout={(tab = 'about') => {
            setAboutTab(tab);
            setAboutOpen(true);
          }}
          onOpenQuota={() => setQuotaOpen(true)}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      </div>

      {/* Center Paper Stage */}
      <main className="relative z-10 flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top Floating Controls + Ansari AccountChrome */}
        <div className="pointer-events-none absolute top-3.5 right-6 left-4 z-20 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open menu"
            className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full border backdrop-blur-xl transition-transform active:scale-95 md:hidden cursor-pointer"
            style={{
              backgroundColor: 'var(--ansari-glass-wash)',
              borderColor: 'var(--ansari-border)',
            }}
          >
            <Menu className="h-[19px] w-[19px] text-[var(--ansari-strong)]" />
          </button>

          <div className="hidden md:block" />

          <div className="pointer-events-auto flex items-center gap-4">
            {activeThread && activeThread.messages.length > 0 && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportMarkdown}
                  title="Export conversation as Markdown"
                  aria-label="Export conversation as Markdown"
                  className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12.5px] font-medium text-[var(--ansari-strong)] backdrop-blur-xl transition-colors hover:bg-[var(--ansari-card)] cursor-pointer"
                  style={{
                    backgroundColor: 'var(--ansari-glass-wash)',
                    borderColor: 'var(--ansari-border)',
                  }}
                >
                  <Download className="h-3.5 w-3.5 text-[var(--ansari-muted-fg)]" />
                  <span className="hidden sm:inline">Export</span>
                </button>

                <button
                  type="button"
                  onClick={handleShareThread}
                  title="Share conversation"
                  className="inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[12.5px] font-medium text-[var(--ansari-strong)] backdrop-blur-xl transition-colors hover:bg-[var(--ansari-card)] cursor-pointer"
                  style={{
                    backgroundColor: 'var(--ansari-glass-wash)',
                    borderColor: 'var(--ansari-border)',
                  }}
                >
                  {shareCopied ? (
                    <Check className="h-3.5 w-3.5 text-[var(--ansari-accent)]" />
                  ) : (
                    <Share2 className="h-3.5 w-3.5 text-[var(--ansari-muted-fg)]" />
                  )}
                  <span>{shareCopied ? 'Link copied' : 'Share'}</span>
                </button>
              </div>
            )}

            {/* Ansari top-right desktop account chrome */}
            <AccountChrome onBeforeLogout={handleNewQuestion} />
          </div>
        </div>

        {/* Welcome Sanctuary vs Active Thread */}
        {!activeThread ? (
          <div className="relative flex flex-1 flex-col items-center justify-center px-4 pb-10 sm:px-8">
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
              className="flex w-full max-w-[672px] flex-col items-center"
            >
              <div className="mb-4 md:mb-5">
                <AnsariMarkBrass height={64} />
              </div>

              <h1
                dir={isArabicSelected ? 'rtl' : 'ltr'}
                className="mb-6 text-center text-[21px] sm:text-[23px] font-medium tracking-[-0.01em] text-[var(--ansari-greeting)]"
              >
                {isArabicSelected
                  ? 'أهلاً بك يا طالب العلم'
                  : 'Welcome, seeker of knowledge'}
              </h1>

              <div className="w-full">
                <ChatComposer
                  onSend={handleSendMessage}
                  placeholder={isArabicSelected ? 'اسأل أنصاري…' : 'Ask Ansari'}
                  autoFocus
                />
              </div>

              {/* Desktop Topic Tabs + Suggestion Lines */}
              <div
                dir={isArabicSelected ? 'rtl' : 'ltr'}
                className={`mt-5 hidden w-full flex-col gap-1 sm:flex ${
                  isArabicSelected ? 'pr-6' : 'pl-6'
                }`}
              >
                {!isArabicSelected && (
                  <div className="mb-1 flex items-center gap-3 px-2 text-[12px]">
                    {SUGGESTED_TOPICS.map((t, idx) => (
                      <button
                        key={t.topic}
                        type="button"
                        onClick={() => setSelectedTopicIdx(idx)}
                        className={`pb-0.5 transition-colors cursor-pointer ${
                          selectedTopicIdx === idx
                            ? 'border-b border-[var(--ansari-accent)] font-medium text-[var(--ansari-strong)]'
                            : 'text-[var(--ansari-muted-fg)] hover:text-[var(--ansari-strong)]'
                        }`}
                      >
                        {t.topic}
                      </button>
                    ))}
                  </div>
                )}
                {desktopSuggestions.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => handleSendMessage(q)}
                    className="group flex items-center gap-2.5 rounded-lg py-1.5 px-2 text-start text-[14.5px] text-[var(--ansari-muted-fg)] transition-colors hover:text-[var(--ansari-strong)] cursor-pointer"
                  >
                    <span className="h-1 w-1 shrink-0 rounded-full bg-[var(--ansari-accent)] opacity-50 transition-opacity group-hover:opacity-100" />
                    <span>{q}</span>
                  </button>
                ))}
              </div>

              {/* Mobile Suggestion Chips */}
              <div
                dir={isArabicSelected ? 'rtl' : 'ltr'}
                className="mt-5 flex w-full gap-2.5 overflow-x-auto pb-1 sm:hidden"
              >
                {allSuggestions.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => handleSendMessage(q)}
                    className="shrink-0 rounded-2xl px-4 py-3 text-start text-[14px] font-medium text-[var(--ansari-fg)] transition-colors active:opacity-80 cursor-pointer"
                    style={{ backgroundColor: 'var(--ansari-surface)' }}
                  >
                    {q}
                  </button>
                ))}
              </div>
            </motion.div>

            <p className="absolute right-4 bottom-4 left-4 text-center text-[12.5px] text-[var(--ansari-muted-fg)]">
              {isArabicSelected
                ? 'يستشهد أنصاري بالمصادر الإسلامية الأصلية، لكنه قد يخطئ. تحقّق دائماً من الأحكام المهمة مع عالم مؤهّل.'
                : 'Ansari cites primary Islamic sources, but can still make mistakes. Verify important rulings with a qualified scholar.'}
            </p>
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex-1 overflow-y-auto px-4 pt-16 pb-8 sm:px-8 md:pt-14">
              <div className="mx-auto w-full max-w-[672px] space-y-7">
                {activeThread.messages.map((msg) =>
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
                        thoughts={msg.thoughts}
                        trace={msg.trace}
                        feedback={msg.feedback}
                        onOpenSources={handleOpenSources}
                        onFeedback={(vote) => handleFeedback(msg.id, vote)}
                        onShare={handleShareThread}
                        onRetry={() => void handleRegenerateMessage(msg.id)}
                      />
                    </div>
                  ),
                )}

                {isStreamingActive && (
                  <div className="w-full space-y-3">
                    <ThinkingLine
                      trace={streamingTrace}
                      thought={streamingThought}
                      statusMessage={streamingStatus}
                      statusMessageAr={streamingStatusAr}
                      events={streamingEvents}
                      isWriting={streamingText.length > 0}
                      language={language}
                      promptHint={streamingPromptHint}
                    />
                    {streamingText.length > 0 && (
                      <>
                        <AnswerProse
                          content={streamingText}
                          documents={streamingDocs}
                          streaming
                          showActions={false}
                        />
                        <GeneratingMark />
                      </>
                    )}
                  </div>
                )}

                {streamError && (
                  <div
                    role="alert"
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--ansari-destructive)]/30 bg-[var(--ansari-surface)] px-4 py-3 text-[14px] text-[var(--ansari-destructive)]"
                  >
                    <span className="flex-1">{streamError}</span>
                    <div className="flex shrink-0 items-center gap-2">
                      {quotaExceeded && (
                        <button
                          type="button"
                          onClick={() => {
                            if (!isSignedIn) {
                              openAuthSheet('login');
                            } else {
                              setQuotaOpen(true);
                            }
                          }}
                          className="inline-flex items-center gap-1.5 rounded-full border border-[var(--ansari-border)] bg-[var(--ansari-card)] px-3.5 py-1.5 text-[12.5px] font-medium text-[var(--ansari-strong)] transition-opacity hover:opacity-90 cursor-pointer"
                        >
                          <span>
                            {!isSignedIn
                              ? isArabicSelected
                                ? 'تسجيل الدخول'
                                : 'Log in'
                              : isArabicSelected
                                ? 'ترقية الحصة'
                                : 'Manage quota'}
                          </span>
                        </button>
                      )}
                      {lastFailedPrompt && !quotaExceeded && (
                        <button
                          type="button"
                          onClick={() => void handleRetryFailed()}
                          className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[var(--ansari-strong)] px-3.5 py-1.5 text-[12.5px] font-medium text-[var(--ansari-card)] transition-opacity hover:opacity-90 cursor-pointer"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>Retry</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}

                <div ref={scrollBottomRef} className="h-2" />
              </div>
            </div>

            <div className="shrink-0 px-4 pt-2 pb-4 sm:px-8">
              <div className="mx-auto w-full max-w-[672px]">
                <ChatComposer
                  onSend={handleSendMessage}
                  onStop={handleStopStream}
                  streaming={isStreamingActive}
                  placeholder={isArabicSelected ? 'اطرح سؤالاً متابعاً…' : 'Ask a follow-up…'}
                />
              </div>
            </div>
          </div>
        )}
      </main>

      <SourcePanel
        open={sourcePanelOpen}
        citations={panelCitations}
        activeMarker={activeMarker}
        onClose={() => setSourcePanelOpen(false)}
      />

      <AboutModal
        open={aboutOpen}
        tab={aboutTab}
        onTabChange={setAboutTab}
        onClose={() => setAboutOpen(false)}
      />

      <QuotaModal
        open={quotaOpen}
        language={language}
        quota={quota}
        onClose={() => setQuotaOpen(false)}
        onQuotaUpdated={(nextQuota, nextToken) => {
          if (nextToken) {
            cohortTokenRef.current = nextToken;
          }
          setQuota(nextQuota);
          setQuotaExceeded(false);
          setStreamError(null);
        }}
        getAuthHeaders={getAuthHeaders}
      />

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        apiKey={apiKey}
        onApiKeyChange={handleApiKeyChange}
        selectedModel={selectedModel}
        onModelChange={handleModelChange}
        language={language}
        onLanguageChange={handleChangeLanguage}
      />

      <AnimatePresence>
        {toastMsg && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-[var(--ansari-strong)] px-4 py-2 text-[13px] font-medium text-[var(--ansari-card)] shadow-lg"
          >
            {toastMsg}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
