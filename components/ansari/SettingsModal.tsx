'use client';

import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Key, Cpu, RefreshCw, X, Shield, Trash2 } from 'lucide-react';
import { AnsariMarkBrass } from './AnsariMark';
import { clearAllPWACaches } from './PWAControls';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  apiKey: string;
  onApiKeyChange: (key: string) => void;
  selectedModel: string;
  onModelChange: (model: string) => void;
  language: string;
  onLanguageChange: (lang: string) => void;
}

interface ModelItem {
  name: string;
  displayName: string;
  description: string;
}

export function SettingsModal({
  open,
  onClose,
  apiKey,
  onApiKeyChange,
  selectedModel,
  onModelChange,
}: SettingsModalProps) {
  const [savedBadge, setSavedBadge] = useState(false);
  const [models, setModels] = useState<ModelItem[]>([
    { name: 'gemini-4-hydrogen', displayName: 'Gemini 4 Hydrogen (Default Flash)', description: 'Primary optimized multimodal AI model for Ansari.' },
    { name: 'gemini-2.5-flash', displayName: 'Gemini 2.5 Flash', description: 'Fast, versatile model for general tasks and reasoning.' },
    { name: 'gemini-2.5-pro', displayName: 'Gemini 2.5 Pro', description: 'Advanced reasoning and deep analysis model.' },
    { name: 'gemini-2.0-flash', displayName: 'Gemini 2.0 Flash', description: 'High-speed real-time multimodal generation model.' },
  ]);
  const [loadingModels, setLoadingModels] = useState(false);
  const [clearingCache, setClearingCache] = useState(false);
  const fetchedRef = useRef(false);

  useEffect(() => {
    if (!open || fetchedRef.current) return;
    fetchedRef.current = true;
    const loadModels = async () => {
      setLoadingModels(true);
      try {
        const headers: Record<string, string> = {};
        if (apiKey) headers['x-ansari-gemini-key'] = apiKey;
        const res = await fetch('/api/v2/models', { headers, cache: 'no-store' });
        if (res.ok) {
          const data = (await res.json()) as { models?: ModelItem[] };
          if (data?.models && Array.isArray(data.models) && data.models.length > 0) {
            setModels(data.models);
          }
        }
      } catch {
        // Ignore
      } finally {
        setLoadingModels(false);
      }
    };
    void loadModels();
  }, [open, apiKey]);

  const handleKeySave = (val: string) => {
    onApiKeyChange(val);
    setSavedBadge(true);
    setTimeout(() => setSavedBadge(false), 2000);
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/55 backdrop-blur-xs"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 10 }}
            transition={{ duration: 0.2 }}
            role="dialog"
            aria-modal="true"
            aria-label="Platform Settings"
            className="relative z-10 flex max-h-[85vh] w-full max-w-[620px] flex-col overflow-hidden rounded-3xl border shadow-2xl"
            style={{
              backgroundColor: 'var(--ansari-sheet)',
              borderColor: 'var(--ansari-border)',
            }}
          >
            <div className="flex items-center justify-between border-b border-[var(--ansari-border)]/70 px-6 py-4">
              <div className="flex items-center gap-3">
                <AnsariMarkBrass height={26} />
                <div>
                  <h2 className="font-prose text-[18px] font-semibold text-[var(--ansari-strong)]">
                    Platform Settings & Environment
                  </h2>
                  <p className="text-[12px] text-[var(--ansari-muted-fg)]">
                    Manage Gemini API keys, dynamic models, and platform preferences
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--ansari-muted-fg)] hover:bg-[var(--ansari-surface)] hover:text-[var(--ansari-strong)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-6 overflow-y-auto px-6 py-6 text-[14.5px] text-[var(--ansari-fg)]">
              {/* API Key Section */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label htmlFor="gemini-key-input" className="flex items-center gap-2 font-medium text-[var(--ansari-strong)]">
                    <Key className="h-4 w-4 text-[var(--ansari-accent)]" />
                    <span>Gemini API Key (Custom Override)</span>
                  </label>
                  {savedBadge && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-[11.5px] font-medium text-emerald-600 dark:text-emerald-400">
                      <Check className="h-3 w-3" />
                      <span>Saved & Active</span>
                    </span>
                  )}
                </div>
                <p className="text-[13px] text-[var(--ansari-muted-fg)]">
                  By default, Ansari operates in public mode without requiring a custom key. If you enter your custom Gemini API key below, it applies instantly to all requests. Clear the key to return to default public mode.
                </p>
                <div className="relative">
                  <input
                    id="gemini-key-input"
                    type="password"
                    defaultValue={apiKey}
                    onChange={(e) => handleKeySave(e.target.value)}
                    placeholder="AIzaSy... (Leave empty for default public mode)"
                    className="w-full rounded-xl border px-3.5 py-2.5 text-[13.5px] text-[var(--ansari-strong)] placeholder:text-[var(--ansari-placeholder)] focus:outline-none"
                    style={{
                      backgroundColor: 'var(--ansari-input-fill)',
                      borderColor: 'var(--ansari-input-rim)',
                    }}
                  />
                </div>
              </div>

              {/* Dynamic Model Selector Section */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label htmlFor="gemini-model-select" className="flex items-center gap-2 font-medium text-[var(--ansari-strong)]">
                    <Cpu className="h-4 w-4 text-[var(--ansari-accent)]" />
                    <span>Active Gemini Model (Dynamic List)</span>
                  </label>
                  {loadingModels && (
                    <span className="flex items-center gap-1 text-[12px] text-[var(--ansari-muted-fg)]">
                      <RefreshCw className="h-3 w-3 animate-spin" />
                      <span>Syncing models…</span>
                    </span>
                  )}
                </div>
                <p className="text-[13px] text-[var(--ansari-muted-fg)]">
                  Models are automatically synchronized daily from Google AI. Select any model to apply it immediately across all conversations.
                </p>
                <select
                  id="gemini-model-select"
                  value={selectedModel}
                  onChange={(e) => onModelChange(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2.5 text-[13.5px] text-[var(--ansari-strong)] focus:outline-none cursor-pointer"
                  style={{
                    backgroundColor: 'var(--ansari-input-fill)',
                    borderColor: 'var(--ansari-input-rim)',
                  }}
                >
                  {models.map((m) => (
                    <option key={m.name} value={m.name} style={{ backgroundColor: 'var(--ansari-card)', color: 'var(--ansari-strong)' }}>
                      {m.displayName} ({m.name})
                    </option>
                  ))}
                </select>
                <p className="text-[12px] italic text-[var(--ansari-muted-fg)]">
                  Active model: <strong className="font-medium text-[var(--ansari-strong)]">{selectedModel}</strong>
                </p>
              </div>

              {/* Environment Variables & Security Status */}
              <div className="rounded-2xl border border-[var(--ansari-border)] bg-[var(--ansari-card)] p-4 space-y-3">
                <div className="flex items-center gap-2 font-medium text-[var(--ansari-strong)]">
                  <Shield className="h-4 w-4 text-[var(--ansari-accent)]" />
                  <span>Environment Variables & Bearer Public Status</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[12.5px] text-[var(--ansari-muted-fg)]">
                  <div className="flex items-center justify-between rounded-lg bg-[var(--ansari-surface)] px-3 py-2">
                    <span>GEMINI_API_KEY</span>
                    <span className="font-medium text-[var(--ansari-strong)]">
                      {apiKey ? 'Custom Override Active' : 'Default Public Mode'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between rounded-lg bg-[var(--ansari-surface)] px-3 py-2">
                    <span>Platform Model</span>
                    <span className="font-medium text-[var(--ansari-strong)]">{selectedModel}</span>
                  </div>
                  <div className="flex items-center justify-between rounded-lg bg-[var(--ansari-surface)] px-3 py-2">
                    <span>Auth Standard</span>
                    <span className="font-medium text-[var(--ansari-strong)]">Bearer Public / Firebase</span>
                  </div>
                  <div className="flex items-center justify-between rounded-lg bg-[var(--ansari-surface)] px-3 py-2">
                    <span>Prompt Standard</span>
                    <span className="font-medium text-[var(--ansari-strong)]">Ansari 1.0-classic (Sunni)</span>
                  </div>
                  <div className="flex items-center justify-between rounded-lg bg-[var(--ansari-surface)] px-3 py-2">
                    <span>Model Sync</span>
                    <span className="font-medium text-[var(--ansari-strong)]">Daily Automatic</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--ansari-border)]/70 px-6 py-4">
              <button
                type="button"
                disabled={clearingCache}
                onClick={() => {
                  setClearingCache(true);
                  void clearAllPWACaches().finally(() => {
                    window.location.reload();
                  });
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--ansari-border)] px-4 py-2 text-[12.5px] font-medium text-[var(--ansari-fg)] transition-colors hover:bg-[var(--ansari-surface)] hover:text-[var(--ansari-strong)] cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5 text-[var(--ansari-accent)]" />
                <span>{clearingCache ? 'Clearing Cache…' : 'Reset PWA Cache'}</span>
              </button>

              <button
                type="button"
                onClick={onClose}
                className="rounded-full bg-[var(--ansari-strong)] px-5 py-2 text-[13.5px] font-medium text-[var(--ansari-card)] transition-opacity hover:opacity-90 cursor-pointer"
              >
                Done
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
