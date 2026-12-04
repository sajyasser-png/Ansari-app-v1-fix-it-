export type SourceType = 'quran' | 'hadith' | 'tafsir' | 'mawsuah' | 'web' | 'other';

export interface DocumentBlock {
  type: 'document';
  source: {
    type: 'text';
    media_type: 'text/plain';
    data: string;
  };
  title: string;
  context?: string;
  citations?: {
    enabled: boolean;
  };
}

export interface Citation {
  marker: number;
  sourceType: SourceType;
  reference: string;
  title: string;
  arabicText?: string;
  englishText?: string;
  grades?: string[];
  chapter?: string;
  lkId?: string;
  externalUrl?: string;
  externalLabel?: string;
}

export type AnsariToolName =
  | 'search_quran'
  | 'search_hadith'
  | 'search_mawsuah'
  | 'search_tafsir_encyclopedia'
  | 'web_search'
  | 'web_fetch'
  | 'google_search'
  | 'url_context';

export interface ToolCallTrace {
  id: string;
  tool: AnsariToolName;
  query: string;
  status: 'searching' | 'done' | 'error';
  resultCount?: number;
  durationMs?: number;
}

export interface LiveEvent {
  id: string;
  kind: 'status' | 'thought' | 'tool_call' | 'tool_result' | 'web_search' | 'error';
  label: string;
  labelAr?: string;
  detail?: string;
  tool?: AnsariToolName;
  status?: 'running' | 'done' | 'error';
  resultCount?: number;
  durationMs?: number;
  ts: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  documents?: DocumentBlock[];
  trace?: ToolCallTrace[];
  thoughts?: string;
  feedback?: 'up' | 'down' | null;
}

export interface Thread {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  messages: ChatMessage[];
}

export interface ShareRecord {
  shareId: string;
  threadId: string;
  name: string;
  createdAt: string;
  messages: ChatMessage[];
}

export interface SuggestedTopic {
  topic: string;
  questions: string[];
}

export type UserTier = 'guest' | 'registered' | 'cohort' | 'admin';

export interface TokenUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface QuotaSnapshot {
  tier: UserTier;
  tierLabel: string;
  tierLabelAr: string;
  dailyLimit: number; // -1 means unlimited
  dailyUsed: number;
  dailyRemaining: number; // -1 means unlimited
  minuteLimit: number;
  minuteUsed: number;
  dailyTokenLimit: number; // -1 means unlimited
  dailyTokensUsed: number;
  maxToolCalls: number;
  resetsAt: string;
  cohortName?: string;
  backend: 'redis' | 'memory';
}

export type StreamFrame =
  | { type: 'status'; phase: string; message: string; messageAr: string; ts: number }
  | { type: 'thought'; content: string; ts: number }
  | {
      type: 'web_search';
      queries: string[];
      sources?: Array<{ title: string; uri: string }>;
      ts: number;
    }
  | { type: 'tool_call'; id: string; tool: AnsariToolName; query: string; ts?: number }
  | {
      type: 'tool_result';
      id: string;
      tool: AnsariToolName;
      resultCount: number;
      ok: boolean;
      durationMs?: number;
      ts?: number;
    }
  | { type: 'documents'; documents: DocumentBlock[] }
  | { type: 'text'; content: string }
  | { type: 'title'; title: string }
  | { type: 'message_id'; id: string }
  | { type: 'quota'; quota: QuotaSnapshot }
  | { type: 'done' }
  | { type: 'error'; message: string };
