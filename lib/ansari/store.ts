import crypto from 'crypto';
import type { ChatMessage, DocumentBlock, ShareRecord, Thread, ToolCallTrace } from './types';

export interface AnalyticsStats {
  totalThreads: number;
  totalMessages: number;
  userMessages: number;
  assistantMessages: number;
  feedbackUp: number;
  feedbackDown: number;
  totalShares: number;
  toolUsage: {
    search_quran: number;
    search_hadith: number;
    search_tafsir_encyclopedia: number;
    search_mawsuah: number;
    web_fetch: number;
    google_search: number;
    url_context: number;
  };
  recentQueries: Array<{
    threadId: string;
    threadName: string;
    question: string;
    timestamp: string;
    sourcesCount: number;
  }>;
}

interface MemoryStore {
  threads: Map<string, Thread>;
  shares: Map<string, ShareRecord>;
  feedback: Map<string, { messageId: string; vote: 'up' | 'down'; comment?: string; createdAt: string }>;
  toolCounts: {
    search_quran: number;
    search_hadith: number;
    search_tafsir_encyclopedia: number;
    search_mawsuah: number;
    web_fetch: number;
    google_search: number;
    url_context: number;
  };
}

const DEFAULT_TOOL_COUNTS: MemoryStore['toolCounts'] = {
  search_quran: 0,
  search_hadith: 0,
  search_tafsir_encyclopedia: 0,
  search_mawsuah: 0,
  web_fetch: 0,
  google_search: 0,
  url_context: 0,
};

const globalForStore = globalThis as unknown as { __ansariStore?: MemoryStore };

function getStore(): MemoryStore {
  if (!globalForStore.__ansariStore) {
    globalForStore.__ansariStore = {
      threads: new Map(),
      shares: new Map(),
      feedback: new Map(),
      toolCounts: { ...DEFAULT_TOOL_COUNTS },
    };
  }
  globalForStore.__ansariStore.toolCounts = {
    ...DEFAULT_TOOL_COUNTS,
    ...globalForStore.__ansariStore.toolCounts,
  };
  return globalForStore.__ansariStore;
}

export function listThreads(): Thread[] {
  return Array.from(getStore().threads.values()).sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
  );
}

export function createThread(name = 'New conversation', id?: string): Thread {
  const now = new Date().toISOString();
  const thread: Thread = {
    id: id || crypto.randomUUID(),
    name,
    createdAt: now,
    updatedAt: now,
    messages: [],
  };
  getStore().threads.set(thread.id, thread);
  return thread;
}

export function getThread(id: string): Thread | undefined {
  return getStore().threads.get(id);
}

export function ensureThread(
  id: string,
  fallbackName = 'New conversation',
  seedHistory?: Array<{ role: 'user' | 'assistant'; content: string }>,
): Thread {
  const existing = getStore().threads.get(id);
  if (existing) return existing;

  const thread = createThread(fallbackName, id);
  if (seedHistory && seedHistory.length > 0) {
    const now = new Date().toISOString();
    thread.messages = seedHistory.map((m) => ({
      id: crypto.randomUUID(),
      role: m.role,
      content: m.content,
      createdAt: now,
    }));
  }
  return thread;
}

export function renameThread(id: string, name: string): Thread | undefined {
  const thread = getStore().threads.get(id);
  if (!thread) return undefined;
  thread.name = name;
  thread.updatedAt = new Date().toISOString();
  return thread;
}

export function deleteThread(id: string): boolean {
  return getStore().threads.delete(id);
}

export function recordToolCall(
  tool:
    | 'search_quran'
    | 'search_hadith'
    | 'search_tafsir_encyclopedia'
    | 'search_mawsuah'
    | 'web_search'
    | 'web_fetch'
    | 'google_search'
    | 'url_context',
): void {
  const store = getStore();
  const key = tool === 'web_search' ? 'google_search' : tool;
  if (key in store.toolCounts) {
    store.toolCounts[key] += 1;
  }
}

export function appendMessage(
  threadId: string,
  msg: {
    role: 'user' | 'assistant';
    content: string;
    documents?: DocumentBlock[];
    trace?: ToolCallTrace[];
  },
): ChatMessage {
  const thread = ensureThread(threadId);
  const message: ChatMessage = {
    id: crypto.randomUUID(),
    role: msg.role,
    content: msg.content,
    createdAt: new Date().toISOString(),
    documents: msg.documents,
    trace: msg.trace,
    feedback: null,
  };
  thread.messages.push(message);
  thread.updatedAt = message.createdAt;
  return message;
}

export function getThreadDocuments(threadId: string): Array<{
  messageId: string;
  documents: DocumentBlock[];
}> {
  const thread = getStore().threads.get(threadId);
  if (!thread) return [];
  return thread.messages
    .filter((m) => m.role === 'assistant' && (m.documents?.length ?? 0) > 0)
    .map((m) => ({
      messageId: m.id,
      documents: (m.documents ?? []).filter((d) => d.citations?.enabled === true),
    }));
}

export function createShare(threadId: string, clientSnapshot?: Thread): ShareRecord | null {
  const thread = getStore().threads.get(threadId) ?? clientSnapshot;
  if (!thread) return null;

  const shareId = crypto.randomBytes(6).toString('base64url');
  const record: ShareRecord = {
    shareId,
    threadId: thread.id,
    name: thread.name,
    createdAt: new Date().toISOString(),
    messages: thread.messages.map((m) => ({ ...m })),
  };
  getStore().shares.set(shareId, record);
  return record;
}

export function getShare(shareId: string): ShareRecord | undefined {
  return getStore().shares.get(shareId);
}

export function saveFeedback(messageId: string, vote: 'up' | 'down', comment?: string): void {
  const store = getStore();
  store.feedback.set(messageId, {
    messageId,
    vote,
    comment,
    createdAt: new Date().toISOString(),
  });
  for (const thread of store.threads.values()) {
    const found = thread.messages.find((m) => m.id === messageId);
    if (found) {
      found.feedback = vote;
      break;
    }
  }
}

export function getAnalyticsStats(): AnalyticsStats {
  const store = getStore();
  const threads = Array.from(store.threads.values());
  let totalMessages = 0;
  let userMessages = 0;
  let assistantMessages = 0;
  const recentQueries: AnalyticsStats['recentQueries'] = [];

  for (const t of threads) {
    totalMessages += t.messages.length;
    for (let i = 0; i < t.messages.length; i++) {
      const m = t.messages[i];
      if (m.role === 'user') {
        userMessages += 1;
        const nextAsst = t.messages[i + 1];
        recentQueries.push({
          threadId: t.id,
          threadName: t.name,
          question: m.content,
          timestamp: m.createdAt,
          sourcesCount:
            nextAsst?.role === 'assistant'
              ? (nextAsst.documents?.filter((d) => d.citations?.enabled).length ?? 0)
              : 0,
        });
      } else {
        assistantMessages += 1;
      }
    }
  }

  let feedbackUp = 0;
  let feedbackDown = 0;
  for (const fb of store.feedback.values()) {
    if (fb.vote === 'up') feedbackUp += 1;
    else feedbackDown += 1;
  }

  recentQueries.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  return {
    totalThreads: threads.length,
    totalMessages,
    userMessages,
    assistantMessages,
    feedbackUp,
    feedbackDown,
    totalShares: store.shares.size,
    toolUsage: { ...store.toolCounts },
    recentQueries: recentQueries.slice(0, 15),
  };
}
