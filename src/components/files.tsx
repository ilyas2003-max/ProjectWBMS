'use client';

import { LoaderCircle, Mic, Paperclip, Square, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { FileRef } from '@/lib/work.ts';

/** Phone photos are several MB. 1600 px is enough to read a bill. */
async function shrink(file: File): Promise<File> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size < 400_000) return file;
  try {
    const image = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
    const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(image.width * scale), height: Math.round(image.height * scale) });
    const pen = canvas.getContext('2d')!;
    pen.fillStyle = '#fff';
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/jpeg', 0.82));
    return blob && blob.size < file.size ? new File([blob], file.name.replace(/\.\w+$/, '.jpg'), { type: 'image/jpeg' }) : file;
  } catch { return file; }
}

async function upload(file: File): Promise<FileRef> {
  const body = new FormData();
  body.append('file', await shrink(file));
  const res = await fetch('/files', { method: 'POST', body }).catch(() => null);
  const r = await res?.json().catch(() => null) as { ok: true; file: FileRef } | { ok: false; error: string } | null;
  if (!r?.ok) throw new Error(r?.error ?? 'The file was not sent. Check your internet and try again.');
  return r.file;
}

function useUploads(multiple: boolean, onChange?: (files: FileRef[]) => void) {
  const [list, setList] = useState<FileRef[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const change = (next: FileRef[]) => { setList(next); onChange?.(next); };
  const add = async (files: File[]) => {
    setError('');
    setBusy(true);
    let next = multiple ? list : [];
    try { for (const f of files) next = [...next, await upload(f)]; } catch (e) { setError((e as Error).message); }
    if (next.length) change(next);
    setBusy(false);
  };
  return { list, busy, error, setError, add, remove: (id: string) => change(list.filter((f) => f.id !== id)) };
}

/** Sends the files at once and puts their ids in hidden fields called `name`. */
export function FilePicker({ name, label, accept, multiple = false, onChange, Icon = Paperclip, look = 'btn-light', iconOnly = false }: {
  name: string; label: string; accept?: string; multiple?: boolean; onChange?: (files: FileRef[]) => void; Icon?: typeof Paperclip;
  /** iconOnly: for a row of icons in a wrapping flex box. The chosen files go on a line of their own below it. */
  look?: string; iconOnly?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const u = useUploads(multiple, onChange);
  return (
    <div className={iconOnly ? 'contents' : ''}>
      <button type="button" className={iconOnly ? 'icon-btn' : look} aria-label={iconOnly ? label : undefined} title={iconOnly ? label : undefined} disabled={u.busy} onClick={() => input.current?.click()}>
        {u.busy ? <LoaderCircle className={`${iconOnly ? 'size-5' : 'size-4'} animate-spin`} aria-hidden /> : <Icon className={iconOnly ? 'size-5' : 'size-4'} strokeWidth={1.7} aria-hidden />}{!iconOnly && (u.busy ? 'Sending file…' : label)}
      </button>
      <input ref={input} type="file" hidden aria-label={label} accept={accept} multiple={multiple} onChange={(e) => {
        const files = [...(e.target.files ?? [])];
        e.target.value = '';
        if (files.length) void u.add(files);
      }} />
      <Chosen name={name} list={u.list} remove={u.remove} />
      {u.error && <p role="alert" className="order-last mt-1 basis-full text-sm font-medium text-red-600">{u.error}</p>}
    </div>
  );
}

function Chosen({ name, list, remove }: { name: string; list: FileRef[]; remove: (id: string) => void }) {
  return (
    <ul className="order-last mt-1.5 flex basis-full flex-wrap gap-1.5 empty:hidden">
      {list.map((f) => (
        <li key={f.id} className="flex max-w-full items-center gap-1 rounded-full bg-gray-100 pl-3 text-xs">
          <input type="hidden" name={name} value={f.id} /><span className="truncate">{f.name}</span>
          <button type="button" className="p-2" aria-label={`Remove ${f.name}`} onClick={() => remove(f.id)}><X className="size-3.5" aria-hidden /></button>
        </li>
      ))}
    </ul>
  );
}

export function VoiceRecorder({ name }: { name: string }) {
  const u = useUploads(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const [on, setOn] = useState(false);
  useEffect(() => () => recorder.current?.stream.getTracks().forEach((t) => t.stop()), []);
  const start = async () => {
    u.setError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const r = new MediaRecorder(stream);
      const parts: Blob[] = [];
      r.ondataavailable = (e) => parts.push(e.data);
      r.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        setOn(false);
        const type = r.mimeType.split(';')[0] || 'audio/webm';
        void u.add([new File(parts, `Voice note.${type.split('/')[1]}`, { type })]);
      };
      recorder.current = r;
      r.start();
      setOn(true);
    } catch { u.setError('The microphone is not available. Allow it for this site and try again.'); }
  };
  return (
    <div className="contents">
      <button type="button" className={`icon-btn ${on ? 'bg-red-50 text-red-700' : ''}`} aria-label={on ? 'Stop recording' : 'Record a voice note'} title={on ? 'Stop recording' : 'Record a voice note'} disabled={u.busy} onClick={() => (on ? recorder.current?.stop() : start())}>
        {u.busy ? <LoaderCircle className="size-5 animate-spin" aria-hidden /> : on ? <Square className="size-5 animate-pulse fill-current" aria-hidden /> : <Mic className="size-5" strokeWidth={1.7} aria-hidden />}
      </button>
      <Chosen name={name} list={u.list} remove={u.remove} />
      {u.error && <p role="alert" className="order-last mt-1 basis-full text-sm font-medium text-red-600">{u.error}</p>}
    </div>
  );
}
