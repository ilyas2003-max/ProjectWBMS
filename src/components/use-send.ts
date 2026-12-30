'use client';

import { useState, useTransition } from 'react';
import type { Result } from '@/app/actions.ts';

/** Runs an action and keeps its problem, if any. What was typed stays in the form until the action worked. */
export function useSend() {
  const [error, setError] = useState('');
  const [pending, start] = useTransition();
  const send = (action: () => Promise<Result>, onDone?: () => void) => start(async () => {
    setError('');
    try {
      const r = await action();
      if (r.ok) onDone?.();
      else setError(r.error);
    } catch {
      setError('Not saved. Check your internet and try again.');
    }
  });
  const onSubmit = (action: (f: FormData) => Promise<Result>, onDone?: () => void) => (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    send(() => action(data), onDone);
  };
  return { send, onSubmit, pending, error };
}
