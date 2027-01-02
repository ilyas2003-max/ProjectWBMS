'use client';

import { Camera, LoaderCircle, Mic, Paperclip, Square, X } from 'lucide-react';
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

function useUploads(multiple: boolean, onChange?: (files: FileRef[]) => void, onBusy?: (busy: boolean) => void) {
  const [list, setList] = useState<FileRef[]>([]);
  const [busy, setShown] = useState(false);
  const setBusy = (b: boolean) => { setShown(b); onBusy?.(b); };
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
export function FilePicker({ name, label, accept, multiple = false, onChange, onBusy, Icon = Paperclip, look = 'btn-light', iconOnly = false }: {
  name: string; label: string; accept?: string; multiple?: boolean; onChange?: (files: FileRef[]) => void; onBusy?: (busy: boolean) => void; Icon?: typeof Paperclip;
  /** iconOnly: for a row of icons in a wrapping flex box. The chosen files go on a line of their own below it. */
  look?: string; iconOnly?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const u = useUploads(multiple, onChange, onBusy);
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

/** Opens the camera, the back one on a phone, and attaches each photo taken, or with `single` only the last one. Nothing can be chosen from the device. */
export function CameraPicker({ name, label, onChange, onBusy, look = 'chip', iconOnly = false, single = false }: {
  name: string; label: string; single?: boolean; onChange?: (files: FileRef[]) => void; onBusy?: (busy: boolean) => void; look?: string; iconOnly?: boolean;
}) {
  const u = useUploads(!single, onChange, onBusy);
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const [opening, setOpening] = useState(false);
  const [ready, setReady] = useState(false);
  const stop = () => { stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null; setReady(false); };
  useEffect(() => () => stream.current?.getTracks().forEach((t) => t.stop()), []);
  const open = async () => {
    u.setError('');
    setOpening(true);
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } } });
      if (!video.current || !dialog.current) s.getTracks().forEach((t) => t.stop()); // the form was left meanwhile
      else {
        stream.current = s;
        video.current.srcObject = s;
        dialog.current.showModal();
      }
    } catch (e) {
      u.setError((e as Error).name === 'NotFoundError' ? 'No camera was found on this device.' : 'The camera is not available. Allow it for this site and try again.');
    }
    setOpening(false);
  };
  const take = async () => {
    const v = video.current!;
    const canvas = Object.assign(document.createElement('canvas'), { width: v.videoWidth, height: v.videoHeight });
    canvas.getContext('2d')!.drawImage(v, 0, 0);
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/jpeg', 0.85));
    dialog.current?.close();
    if (blob) void u.add([new File([blob], single ? 'Photo.jpg' : `Photo ${u.list.length + 1}.jpg`, { type: 'image/jpeg' })]);
    else u.setError('The photo was not taken. Try again.');
  };
  const wait = opening || u.busy;
  const size = iconOnly ? 'size-5' : 'size-4';
  return (
    <div className={iconOnly ? 'contents' : ''}>
      <button type="button" className={iconOnly ? 'icon-btn' : look} aria-label={iconOnly ? label : undefined} title={iconOnly ? label : undefined} disabled={wait} onClick={open}>
        {wait ? <LoaderCircle className={`${size} animate-spin`} aria-hidden /> : <Camera className={size} strokeWidth={1.7} aria-hidden />}{!iconOnly && (u.busy ? 'Sending photo…' : opening ? 'Opening camera…' : label)}
      </button>
      <dialog ref={dialog} aria-label="Camera" onClose={stop} className="m-auto w-[min(40rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl bg-black shadow-xl backdrop:bg-black/70">
        <video ref={video} autoPlay muted playsInline onLoadedData={() => setReady(true)} className="max-h-[70dvh] min-h-48 w-full object-contain" />
        <div className="grid grid-cols-2 gap-2 p-3">
          <button type="button" className="btn-light" onClick={() => dialog.current?.close()}>Cancel</button>
          <button type="button" autoFocus className="btn bg-white text-black hover:bg-gray-200 disabled:hover:bg-white" disabled={!ready} onClick={take}><Camera className="size-4" aria-hidden />Take photo</button>
        </div>
      </dialog>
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
          <button type="button" className="p-3 sm:p-2" aria-label={`Remove ${f.name}`} onClick={() => remove(f.id)}><X className="size-3.5" aria-hidden /></button>
        </li>
      ))}
    </ul>
  );
}

/** MP4 where the browser can record it: iPhones play that, but not every other kind. */
const VOICE = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4'];

export function VoiceRecorder({ name, onChange }: { name: string; onChange?: (files: FileRef[]) => void }) {
  const u = useUploads(false, onChange);
  const recorder = useRef<MediaRecorder | null>(null);
  const [on, setOn] = useState(false);
  useEffect(() => () => recorder.current?.stream.getTracks().forEach((t) => t.stop()), []);
  const start = async () => {
    u.setError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = VOICE.find((t) => MediaRecorder.isTypeSupported(t));
      const r = new MediaRecorder(stream, mimeType ? { mimeType } : {});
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
