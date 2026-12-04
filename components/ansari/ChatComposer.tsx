'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp, Square } from 'lucide-react';

interface ChatComposerProps {
  onSend: (text: string) => void;
  onStop?: () => void;
  streaming?: boolean;
  disabled?: boolean;
  placeholder?: string;
  autoFocus?: boolean;
}

export function ChatComposer({
  onSend,
  onStop,
  streaming = false,
  disabled = false,
  placeholder = 'Ask Ansari',
  autoFocus = false,
}: ChatComposerProps) {
  const [value, setValue] = useState('');
  const [focused, setFocused] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (autoFocus && textareaRef.current) {
      textareaRef.current.focus();
    }
  }, [autoFocus]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [value]);

  const canSend = value.trim().length > 0 && !disabled && !streaming;

  const submit = () => {
    const trimmed = value.trim();
    if (!trimmed || disabled || streaming) return;
    setValue('');
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
    onSend(trimmed);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };

  return (
    <div
      className="w-full rounded-[24px] border transition-shadow duration-200"
      style={{
        backgroundColor: 'var(--ansari-card)',
        borderColor: focused ? 'var(--ansari-border)' : 'var(--ansari-input-rim)',
        boxShadow: focused
          ? 'var(--ansari-composer-shadow-focus)'
          : 'var(--ansari-composer-shadow)',
      }}
    >
      <div className="flex items-end gap-2 p-2.5 pl-4">
        <textarea
          ref={textareaRef}
          rows={1}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={handleKeyDown}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          disabled={disabled}
          placeholder={placeholder}
          aria-label={placeholder}
          dir="auto"
          className="max-h-[180px] min-h-[38px] flex-1 resize-none bg-transparent py-1.5 text-[15px] font-normal leading-[1.55] text-[var(--ansari-strong)] placeholder:text-[var(--ansari-placeholder)] focus:outline-none"
        />

        {streaming && onStop ? (
          <button
            type="button"
            onClick={onStop}
            aria-label="Stop generating"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--ansari-strong)] text-[var(--ansari-card)] transition-transform hover:scale-[1.03] active:scale-95 cursor-pointer"
          >
            <Square className="h-3.5 w-3.5 fill-current" />
          </button>
        ) : (
          <button
            type="button"
            onClick={submit}
            disabled={!canSend}
            aria-label="Send question"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-all duration-150 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
            style={{
              background: canSend
                ? 'linear-gradient(145deg, #E2BE82 0%, #C49A63 45%, #9B713E 100%)'
                : 'var(--ansari-lifted)',
              color: canSend ? '#FFFFFF' : 'var(--ansari-muted-fg)',
              boxShadow: canSend
                ? 'inset 0 1px 1px rgba(255,255,255,0.45), 0 2px 6px rgba(117,81,44,0.28)'
                : 'none',
            }}
          >
            <ArrowUp className="h-[18px] w-[18px] stroke-[2.3]" />
          </button>
        )}
      </div>
    </div>
  );
}
