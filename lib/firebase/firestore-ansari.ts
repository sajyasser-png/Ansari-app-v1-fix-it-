import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './client';
import type {
  ChatMessage,
  DocumentBlock,
  ShareRecord,
  Thread,
} from '@/lib/ansari/types';

export interface UserProfileDoc {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
  preferredLanguage: string;
  theme: 'light' | 'dark';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

const VALID_LANGUAGES = new Set([
  'auto',
  'English',
  'Arabic',
  'French',
  'Turkish',
  'Indonesian',
  'Urdu',
  'Bosnian',
]);

export function sanitizeFirestoreId(raw: string, fallbackPrefix = 'id'): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 120);
  return cleaned.length > 0 ? cleaned : `${fallbackPrefix}_${Date.now()}`;
}

function clampString(val: string | undefined | null, max: number, fallback = ''): string {
  const str = (val ?? '').trim();
  if (!str) return fallback;
  return str.slice(0, max);
}

function normalizeLanguage(lang?: string): string {
  if (lang && VALID_LANGUAGES.has(lang)) return lang;
  return 'auto';
}

function normalizeTheme(theme?: string): 'light' | 'dark' {
  return theme === 'dark' ? 'dark' : 'light';
}

function toIsoString(ts: unknown): string {
  if (ts instanceof Timestamp) {
    return ts.toDate().toISOString();
  }
  if (typeof ts === 'string' && ts.length > 0) {
    return ts;
  }
  return new Date().toISOString();
}

function sanitizeDocuments(docs?: DocumentBlock[]): Array<Record<string, unknown>> {
  if (!Array.isArray(docs) || docs.length === 0) return [];
  return docs.slice(0, 15).map((d) => {
    const out: Record<string, unknown> = {
      type: 'document',
      title: clampString(d.title, 240, 'Source'),
      source: {
        type: 'text',
        media_type: 'text/plain',
        data: clampString(d.source?.data, 4000, ''),
      },
    };
    if (d.context) {
      out.context = clampString(d.context, 400);
    }
    if (d.citations && typeof d.citations.enabled === 'boolean') {
      out.citations = { enabled: d.citations.enabled };
    }
    return out;
  });
}

function parseDocuments(raw: unknown): DocumentBlock[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 15).map((item) => {
    const rec = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const src = (
      rec.source && typeof rec.source === 'object' ? rec.source : {}
    ) as Record<string, unknown>;
    const cit = (
      rec.citations && typeof rec.citations === 'object' ? rec.citations : null
    ) as Record<string, unknown> | null;
    const block: DocumentBlock = {
      type: 'document',
      title: typeof rec.title === 'string' ? rec.title : 'Source',
      source: {
        type: 'text',
        media_type: 'text/plain',
        data: typeof src.data === 'string' ? src.data : '',
      },
    };
    if (typeof rec.context === 'string') {
      block.context = rec.context;
    }
    if (cit && typeof cit.enabled === 'boolean') {
      block.citations = { enabled: cit.enabled };
    }
    return block;
  });
}

const inFlightProfileSync = new Map<string, Promise<UserProfileDoc>>();

/**
 * Create or update the user's private profile document at `/users/{uid}`.
 * Deduplicated per UID to avoid race conditions when onAuthStateChanged and
 * signInWithPopup fire concurrently.
 */
export async function ensureUserProfile(
  user: User,
  prefs?: { preferredLanguage?: string; theme?: 'light' | 'dark' },
): Promise<UserProfileDoc> {
  const uid = sanitizeFirestoreId(user.uid, 'user');
  const existingPromise = inFlightProfileSync.get(uid);
  if (existingPromise) {
    return existingPromise;
  }

  const syncPromise = (async (): Promise<UserProfileDoc> => {
    const path = `users/${uid}`;
    const ref = doc(db, 'users', uid);

    const displayName = clampString(
      user.displayName || user.email?.split('@')[0],
      120,
      'Seeker of Knowledge',
    );
    const email = clampString(user.email, 254, `${uid}@users.ansari.local`);
    const photoURL = clampString(user.photoURL, 1024);

    try {
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        const payload: Record<string, unknown> = {
          uid,
          displayName,
          email,
          preferredLanguage: normalizeLanguage(prefs?.preferredLanguage),
          theme: normalizeTheme(prefs?.theme),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (photoURL) payload.photoURL = photoURL;
        await setDoc(ref, payload);
        return {
          uid,
          displayName,
          email,
          photoURL: photoURL || undefined,
          preferredLanguage: normalizeLanguage(prefs?.preferredLanguage),
          theme: normalizeTheme(prefs?.theme),
        };
      }

      const existing = snap.data() as Partial<UserProfileDoc>;
      const updatePayload: Record<string, unknown> = {
        displayName,
        email,
        preferredLanguage: normalizeLanguage(existing.preferredLanguage || prefs?.preferredLanguage),
        theme: normalizeTheme(existing.theme || prefs?.theme),
        updatedAt: serverTimestamp(),
      };
      if (photoURL) updatePayload.photoURL = photoURL;

      try {
        await updateDoc(ref, updatePayload);
      } catch (updateErr) {
        // If the document was concurrently deleted, recreate it cleanly
        const createPayload: Record<string, unknown> = {
          uid,
          displayName,
          email,
          preferredLanguage: normalizeLanguage(prefs?.preferredLanguage),
          theme: normalizeTheme(prefs?.theme),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (photoURL) createPayload.photoURL = photoURL;
        await setDoc(ref, createPayload);
      }

      return {
        uid,
        displayName,
        email,
        photoURL: photoURL || existing.photoURL,
        preferredLanguage: normalizeLanguage(existing.preferredLanguage || prefs?.preferredLanguage),
        theme: normalizeTheme(existing.theme || prefs?.theme),
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  })().finally(() => {
    inFlightProfileSync.delete(uid);
  });

  inFlightProfileSync.set(uid, syncPromise);
  return syncPromise;
}

export async function updateUserPreferences(
  uid: string,
  prefs: { preferredLanguage?: string; theme?: 'light' | 'dark' },
): Promise<void> {
  const safeUid = sanitizeFirestoreId(uid, 'user');
  const path = `users/${safeUid}`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (prefs.preferredLanguage) {
    payload.preferredLanguage = normalizeLanguage(prefs.preferredLanguage);
  }
  if (prefs.theme) {
    payload.theme = normalizeTheme(prefs.theme);
  }
  try {
    await updateDoc(doc(db, 'users', safeUid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Subscribe in real time to the authenticated user's threads (metadata).
 */
export function subscribeToUserThreads(
  uid: string,
  onChange: (threads: Array<Omit<Thread, 'messages'> & { messageCount: number; lastPreview: string }>) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const safeUid = sanitizeFirestoreId(uid, 'user');
  const path = `users/${safeUid}/threads`;
  const q = query(collection(db, 'users', safeUid, 'threads'), where('ownerId', '==', safeUid));

  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          name: typeof data.name === 'string' ? data.name : 'New question',
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
          messageCount: typeof data.messageCount === 'number' ? data.messageCount : 0,
          lastPreview: typeof data.lastPreview === 'string' ? data.lastPreview : '',
        };
      });
      list.sort((a, b) => (b.updatedAt > a.updatedAt ? 1 : b.updatedAt < a.updatedAt ? -1 : 0));
      onChange(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        onError?.(e instanceof Error ? e : new Error(String(e)));
      }
    },
  );
}

/**
 * Subscribe in real time to messages inside a specific thread.
 */
export function subscribeToThreadMessages(
  uid: string,
  threadId: string,
  onChange: (messages: ChatMessage[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const safeUid = sanitizeFirestoreId(uid, 'user');
  const safeThreadId = sanitizeFirestoreId(threadId, 'thread');
  const path = `users/${safeUid}/threads/${safeThreadId}/messages`;
  const q = query(
    collection(db, 'users', safeUid, 'threads', safeThreadId, 'messages'),
    where('ownerId', '==', safeUid),
    where('threadId', '==', safeThreadId),
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => {
        const data = d.data();
        const rawFeedback = data.feedback;
        const feedback: 'up' | 'down' | null =
          rawFeedback === 'up' || rawFeedback === 'down' ? rawFeedback : null;
        return {
          sequence: typeof data.sequence === 'number' ? data.sequence : 0,
          msg: {
            id: d.id,
            role: data.role === 'assistant' ? ('assistant' as const) : ('user' as const),
            content: typeof data.content === 'string' ? data.content : '',
            createdAt: toIsoString(data.createdAt),
            documents: parseDocuments(data.documents),
            feedback,
          },
        };
      });
      items.sort((a, b) => a.sequence - b.sequence);
      onChange(items.map((item) => item.msg));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        onError?.(e instanceof Error ? e : new Error(String(e)));
      }
    },
  );
}

/**
 * Create a thread + its initial user message atomically in one batch.
 */
export async function createThreadWithMessage(
  uid: string,
  threadId: string,
  threadName: string,
  userMessage: ChatMessage,
): Promise<void> {
  const safeUid = sanitizeFirestoreId(uid, 'user');
  const safeThreadId = sanitizeFirestoreId(threadId, 'thread');
  const safeMsgId = sanitizeFirestoreId(userMessage.id, 'user');
  const path = `users/${safeUid}/threads/${safeThreadId}`;

  try {
    const batch = writeBatch(db);
    const threadRef = doc(db, 'users', safeUid, 'threads', safeThreadId);
    const msgRef = doc(db, 'users', safeUid, 'threads', safeThreadId, 'messages', safeMsgId);

    batch.set(threadRef, {
      ownerId: safeUid,
      name: clampString(threadName, 160, 'New question'),
      messageCount: 1,
      lastPreview: clampString(userMessage.content, 280),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(msgRef, {
      ownerId: safeUid,
      threadId: safeThreadId,
      role: 'user',
      content: clampString(userMessage.content, 32000, ' '),
      sequence: 0,
      feedback: 'none',
      documents: [],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/**
 * Append a user or assistant message to an existing Firestore thread and update thread metadata.
 */
export async function appendMessageToThread(
  uid: string,
  threadId: string,
  message: ChatMessage,
  sequence: number,
  nextMessageCount: number,
  optionalNewName?: string,
): Promise<void> {
  const safeUid = sanitizeFirestoreId(uid, 'user');
  const safeThreadId = sanitizeFirestoreId(threadId, 'thread');
  const safeMsgId = sanitizeFirestoreId(message.id, 'msg');
  const path = `users/${safeUid}/threads/${safeThreadId}/messages/${safeMsgId}`;

  try {
    const batch = writeBatch(db);
    const threadRef = doc(db, 'users', safeUid, 'threads', safeThreadId);
    const msgRef = doc(db, 'users', safeUid, 'threads', safeThreadId, 'messages', safeMsgId);

    batch.set(msgRef, {
      ownerId: safeUid,
      threadId: safeThreadId,
      role: message.role === 'assistant' ? 'assistant' : 'user',
      content: clampString(message.content, 32000, ' '),
      sequence: Math.max(0, Math.min(10000, Math.floor(sequence))),
      feedback:
        message.feedback === 'up' || message.feedback === 'down'
          ? message.feedback
          : 'none',
      documents: sanitizeDocuments(message.documents),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const threadUpdate: Record<string, unknown> = {
      messageCount: Math.max(0, Math.min(5000, Math.floor(nextMessageCount))),
      lastPreview: clampString(message.content, 280),
      updatedAt: serverTimestamp(),
    };
    if (optionalNewName && optionalNewName.trim().length > 0) {
      threadUpdate.name = clampString(optionalNewName, 160, 'New question');
    }
    batch.update(threadRef, threadUpdate);

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function renameFirestoreThread(
  uid: string,
  threadId: string,
  newName: string,
): Promise<void> {
  const safeUid = sanitizeFirestoreId(uid, 'user');
  const safeThreadId = sanitizeFirestoreId(threadId, 'thread');
  const path = `users/${safeUid}/threads/${safeThreadId}`;
  try {
    await updateDoc(doc(db, 'users', safeUid, 'threads', safeThreadId), {
      name: clampString(newName, 160, 'Untitled conversation'),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteFirestoreMessages(
  uid: string,
  threadId: string,
  messageIds: string[],
  remainingCount: number,
  lastPreview: string,
): Promise<void> {
  const safeUid = sanitizeFirestoreId(uid, 'user');
  const safeThreadId = sanitizeFirestoreId(threadId, 'thread');
  const path = `users/${safeUid}/threads/${safeThreadId}/messages`;

  try {
    const batch = writeBatch(db);
    for (const rawId of messageIds) {
      const safeMsgId = sanitizeFirestoreId(rawId, 'msg');
      batch.delete(doc(db, 'users', safeUid, 'threads', safeThreadId, 'messages', safeMsgId));
    }
    batch.update(doc(db, 'users', safeUid, 'threads', safeThreadId), {
      messageCount: Math.max(0, Math.min(5000, Math.floor(remainingCount))),
      lastPreview: clampString(lastPreview, 280),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteFirestoreThread(uid: string, threadId: string): Promise<void> {
  const safeUid = sanitizeFirestoreId(uid, 'user');
  const safeThreadId = sanitizeFirestoreId(threadId, 'thread');
  const path = `users/${safeUid}/threads/${safeThreadId}`;

  try {
    const msgsQuery = query(
      collection(db, 'users', safeUid, 'threads', safeThreadId, 'messages'),
      where('ownerId', '==', safeUid),
      where('threadId', '==', safeThreadId),
    );
    const msgsSnap = await getDocs(msgsQuery);
    const batch = writeBatch(db);
    for (const msgDoc of msgsSnap.docs) {
      batch.delete(msgDoc.ref);
    }
    batch.delete(doc(db, 'users', safeUid, 'threads', safeThreadId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function recordFirestoreFeedback(
  uid: string,
  threadId: string,
  messageId: string,
  vote: 'up' | 'down',
  comment = '',
): Promise<void> {
  const safeUid = sanitizeFirestoreId(uid, 'user');
  const safeThreadId = sanitizeFirestoreId(threadId, 'thread');
  const safeMsgId = sanitizeFirestoreId(messageId, 'msg');
  const feedbackId = sanitizeFirestoreId(`${safeUid}_${safeMsgId}`, 'fb');
  const feedbackPath = `feedback/${feedbackId}`;

  try {
    // 1. Update message doc's feedback flag if it exists
    const msgRef = doc(db, 'users', safeUid, 'threads', safeThreadId, 'messages', safeMsgId);
    const msgSnap = await getDoc(msgRef);
    if (msgSnap.exists()) {
      await updateDoc(msgRef, {
        feedback: vote,
        updatedAt: serverTimestamp(),
      });
    }

    // 2. Record/update in /feedback/{feedbackId}
    const fbRef = doc(db, 'feedback', feedbackId);
    const fbSnap = await getDoc(fbRef);
    if (fbSnap.exists()) {
      await updateDoc(fbRef, {
        vote,
        comment: clampString(comment, 500),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(fbRef, {
        ownerId: safeUid,
        threadId: safeThreadId,
        messageId: safeMsgId,
        vote,
        comment: clampString(comment, 500),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, feedbackPath);
  }
}

export async function createFirestoreShare(
  uid: string,
  shareId: string,
  thread: Thread,
): Promise<string> {
  const safeUid = sanitizeFirestoreId(uid, 'user');
  const safeShareId = sanitizeFirestoreId(shareId, 'share');
  const safeThreadId = sanitizeFirestoreId(thread.id, 'thread');
  const path = `shares/${safeShareId}`;

  const snapshotMessages = thread.messages.slice(0, 40).map((m, idx) => ({
    id: sanitizeFirestoreId(m.id || `msg_${idx}`, 'msg'),
    role: m.role === 'assistant' ? 'assistant' : 'user',
    content: clampString(m.content, 32000, ' '),
    createdAt: m.createdAt || new Date().toISOString(),
    documents: sanitizeDocuments(m.documents),
  }));

  if (snapshotMessages.length === 0) {
    throw new Error('Cannot share an empty conversation.');
  }

  try {
    await setDoc(doc(db, 'shares', safeShareId), {
      shareId: safeShareId,
      ownerId: safeUid,
      threadId: safeThreadId,
      name: clampString(thread.name, 160, 'Shared conversation'),
      messages: snapshotMessages,
      createdAt: serverTimestamp(),
    });
    return safeShareId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function getFirestoreShare(shareId: string): Promise<ShareRecord | null> {
  const safeShareId = sanitizeFirestoreId(shareId, 'share');
  const path = `shares/${safeShareId}`;
  try {
    const snap = await getDoc(doc(db, 'shares', safeShareId));
    if (!snap.exists()) return null;
    const data = snap.data();
    const rawMessages = Array.isArray(data.messages) ? data.messages : [];
    const messages: ChatMessage[] = rawMessages.map((item, idx) => {
      const rec = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      return {
        id: typeof rec.id === 'string' ? rec.id : `msg_${idx}`,
        role: rec.role === 'assistant' ? 'assistant' : 'user',
        content: typeof rec.content === 'string' ? rec.content : '',
        createdAt: typeof rec.createdAt === 'string' ? rec.createdAt : new Date().toISOString(),
        documents: parseDocuments(rec.documents),
      };
    });
    return {
      shareId: safeShareId,
      threadId: typeof data.threadId === 'string' ? data.threadId : safeShareId,
      name: typeof data.name === 'string' ? data.name : 'Shared Ansari conversation',
      createdAt: toIsoString(data.createdAt),
      messages,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

/**
 * Migrate any guest localStorage threads into the newly signed-in user's Firestore space.
 */
export async function migrateGuestThreadsToFirestore(
  uid: string,
  localThreads: Thread[],
): Promise<number> {
  if (localThreads.length === 0) return 0;
  const safeUid = sanitizeFirestoreId(uid, 'user');
  let migratedCount = 0;

  for (const thread of localThreads.slice(0, 15)) {
    if (!thread.messages || thread.messages.length === 0) continue;
    const safeThreadId = sanitizeFirestoreId(thread.id, 'thread');
    const threadPath = `users/${safeUid}/threads/${safeThreadId}`;
    const threadRef = doc(db, 'users', safeUid, 'threads', safeThreadId);

    let alreadyExists = false;
    try {
      const existingSnap = await getDoc(threadRef);
      alreadyExists = existingSnap.exists();
    } catch (error) {
      if (error instanceof Error && error.message.toLowerCase().includes('permission')) {
        handleFirestoreError(error, OperationType.GET, threadPath);
      }
      continue;
    }

    if (alreadyExists) continue;

    try {
      const msgsToMigrate = thread.messages.slice(0, 100);
      const batch = writeBatch(db);
      const lastMsg = msgsToMigrate[msgsToMigrate.length - 1];
      batch.set(threadRef, {
        ownerId: safeUid,
        name: clampString(thread.name, 160, 'Imported conversation'),
        messageCount: msgsToMigrate.length,
        lastPreview: clampString(lastMsg?.content, 280),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const usedMsgIds = new Set<string>();
      msgsToMigrate.forEach((msg, idx) => {
        let safeMsgId = sanitizeFirestoreId(msg.id || `msg_${idx}`, 'msg');
        if (usedMsgIds.has(safeMsgId)) {
          safeMsgId = sanitizeFirestoreId(`${safeMsgId}_${idx}`, 'msg');
        }
        usedMsgIds.add(safeMsgId);
        const msgRef = doc(db, 'users', safeUid, 'threads', safeThreadId, 'messages', safeMsgId);
        batch.set(msgRef, {
          ownerId: safeUid,
          threadId: safeThreadId,
          role: msg.role === 'assistant' ? 'assistant' : 'user',
          content: clampString(msg.content, 32000, ' '),
          sequence: idx,
          feedback:
            msg.feedback === 'up' || msg.feedback === 'down' ? msg.feedback : 'none',
          documents: sanitizeDocuments(msg.documents),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });

      await batch.commit();
      migratedCount += 1;
    } catch (error) {
      if (error instanceof Error && error.message.toLowerCase().includes('permission')) {
        handleFirestoreError(error, OperationType.CREATE, threadPath);
      }
    }
  }

  return migratedCount;
}

/**
 * Permanently delete all Firestore documents owned by a user (for `/delete-account`).
 */
export async function deleteAllUserFirestoreData(uid: string): Promise<void> {
  const safeUid = sanitizeFirestoreId(uid, 'user');
  const path = `users/${safeUid}`;

  try {
    // 1. Delete all threads and their messages subcollections
    const threadsSnap = await getDocs(
      query(collection(db, 'users', safeUid, 'threads'), where('ownerId', '==', safeUid)),
    );
    for (const threadDoc of threadsSnap.docs) {
      const msgsSnap = await getDocs(
        query(
          collection(db, 'users', safeUid, 'threads', threadDoc.id, 'messages'),
          where('ownerId', '==', safeUid),
          where('threadId', '==', threadDoc.id),
        ),
      );
      const batch = writeBatch(db);
      for (const m of msgsSnap.docs) {
        batch.delete(m.ref);
      }
      batch.delete(threadDoc.ref);
      await batch.commit();
    }

    // 2. Delete user-owned feedback docs
    const fbSnap = await getDocs(
      query(collection(db, 'feedback'), where('ownerId', '==', safeUid)),
    );
    if (!fbSnap.empty) {
      const fbBatch = writeBatch(db);
      for (const fbDoc of fbSnap.docs) {
        fbBatch.delete(fbDoc.ref);
      }
      await fbBatch.commit();
    }

    // 3. Delete private user profile
    await deleteDoc(doc(db, 'users', safeUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
