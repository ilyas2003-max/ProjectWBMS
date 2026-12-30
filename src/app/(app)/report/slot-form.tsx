'use client';

import { ImagePlus, LoaderCircle, MapPin, SendHorizontal } from 'lucide-react';
import { useEffect, useRef, useState, useTransition } from 'react';
import { submitReportAction } from '@/app/actions.ts';
import { ClientPicker } from '@/components/client-picker.tsx';
import { FileLinks } from '@/components/file-links.tsx';
import { FilePicker } from '@/components/files.tsx';
import { SLOT_NAME, type ReportStatus, type Slot } from '@/lib/rules.ts';
import type { FileRef } from '@/lib/work.ts';
import type { Client, ClientChoice } from '@/server/clients.ts';

const HINT: Record<Slot, string> = {
  morning: "Today's work plan and targets", afternoon: 'Work progress and challenges',
  closing: "Completed work, pending tasks and tomorrow's plan",
};
type Location = { lat: number; lng: number; accuracyM: number };
type Props = {
  slot: Slot; savedText: string; clients: Client[]; savedClients: string[]; photos: FileRef[]; place: string; status: ReportStatus; sentAt: string | null; limit: string;
  /** Morning only, once the on-time limit has passed. */
  lateUntil: string | null; closedAt: string | null;
};

const locate = () => new Promise<Location>((ok, fail) => {
  if (!navigator.geolocation) return fail(new Error('This browser cannot share a location.'));
  navigator.geolocation.getCurrentPosition(
    ({ coords: c }) => ok({ lat: c.latitude, lng: c.longitude, accuracyM: c.accuracy }),
    (e) => fail(new Error(e.code === e.PERMISSION_DENIED
      ? 'Location is blocked. Allow it for this site in your browser settings, then tap Location again.'
      : 'Your location was not found. Turn on GPS and try again.')),
    { enableHighAccuracy: true, timeout: 20_000, maximumAge: 60_000 },
  );
});

export function SlotForm({ slot, savedText, clients, savedClients, photos, place, status, sentAt, limit, lateUntil, closedAt }: Props) {
  const [text, setText] = useState(savedText);
  const [location, setLocation] = useState<Location | null>(null);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState('');
  const [away, setAway] = useState<{ distanceKm: string; usualPlace: string } | null>(null);
  /** null: not touched, so an edit keeps what was saved. */
  const [choice, setChoice] = useState<ClientChoice | null>(null);
  const [added, setAdded] = useState<FileRef[]>([]);
  const [round, setRound] = useState(0);
  const [pending, start] = useTransition();
  const sent = sentAt !== null;
  const changed = text.trim() !== savedText.trim() || choice !== null || added.length > 0;
  const name = `${SLOT_NAME[slot]} Report`;

  const addLocation = async () => {
    setError('');
    setLocating(true);
    try { setLocation(await locate()); } catch (e) { setError((e as Error).message); }
    setLocating(false);
  };
  const submit = (reason?: string) => start(async () => {
    setError('');
    try {
      const r = await submitReportAction({ slot, text, reason, location: location ?? undefined, clients: choice ?? undefined, photoIds: added.map((f) => f.id) });
      if (r.ok) { setAway(null); setLocation(null); setChoice(null); setAdded([]); setRound((n) => n + 1); }
      else if ('needsReason' in r) setAway(r);
      else { setAway(null); setError(r.error); }
    } catch {
      setAway(null);
      setError('Not sent. Check your internet and try again. Your text is still here.');
    }
  });

  const onTime = status === 'on_time';
  const sentColor = !onTime ? 'text-red-600' : slot === 'morning' ? 'text-blue-600' : 'text-green-700';
  return (
    <section aria-label={name} className="grid grid-cols-[1fr_auto] items-start gap-3 p-4 sm:grid-cols-[180px_1fr_auto] sm:gap-4">
      <div className="col-span-2 sm:col-span-1">
        <h2 className="text-base leading-tight font-bold">{name}</h2>
        <p className={`mt-0.5 text-xs ${slot === 'morning' ? 'font-semibold text-red-600' : 'text-gray-600'}`}>Before {limit}</p>
        {lateUntil && !sent && !closedAt && <p className="text-[11px] leading-tight font-semibold text-red-600">Late now. You can still send it until {lateUntil}.</p>}
        {sent && <p className={`mt-1 text-[11px] font-semibold ${sentColor}`}>Submitted ✓ {sentAt} · {onTime ? 'On time' : 'Late'}</p>}
        {!sent && status === 'missed' && <p className="mt-1 text-[11px] font-semibold text-gray-600">Missed</p>}
      </div>
      {closedAt ? <p className="col-span-2 rounded-xl bg-gray-50 px-3 py-2.5 text-sm text-gray-600">Closed at {closedAt}. No morning report was sent.</p> : (
        <>
          <div className="min-w-0">
            <textarea aria-label={name} className={`input min-h-24 resize-y ${sent && onTime && slot === 'morning' ? 'text-blue-700' : ''}`} rows={3} maxLength={5000} placeholder={HINT[slot]} value={text} onChange={(e) => setText(e.target.value)} />
            <div key={round} className="mt-2">
              <ClientPicker clients={clients} multiple initial={savedClients} onChange={setChoice} empty="No client" />
              {sent && <p className="mt-2 flex gap-1 text-xs text-gray-700"><MapPin className="mt-0.5 size-3.5 shrink-0 text-green-700" aria-hidden />{place}</p>}
              <FileLinks files={photos} />
              <div className="mt-2 flex flex-wrap items-start gap-2">
                <button type="button" className={`chip ${sent || location ? 'border-green-300 text-green-700 disabled:opacity-100' : ''}`} onClick={addLocation} disabled={sent || locating || pending}
                  title={sent ? 'The location of your first submit is kept' : undefined}>
                  {locating ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <MapPin className="size-4" strokeWidth={1.8} aria-hidden />}
                  {locating ? 'Finding you…' : location ? `Location added (±${Math.round(location.accuracyM)} m)` : 'Location'}
                </button>
                <FilePicker name="photoIds" label="Add photo" accept="image/*" multiple onChange={setAdded} Icon={ImagePlus} look="chip" />
              </div>
            </div>
            {!sent && !location && !error && <p className="mt-1.5 flex gap-1 text-[11px] text-amber-700"><MapPin className="mt-0.5 size-3 shrink-0" aria-hidden />Location is required — tap the Location button before submitting.</p>}
            {sent && <p className="mt-1.5 text-[11px] text-gray-500">You can edit this until midnight.</p>}
            {error && <p role="alert" className="mt-2 text-sm font-medium text-red-600">{error}</p>}
          </div>
          <button type="button" className="btn size-11 px-0 sm:size-10" aria-label={`${sent ? 'Update' : 'Submit'} ${name}`} title={sent ? 'Update' : 'Submit'} onClick={() => submit()} disabled={pending || !text.trim() || (sent ? !changed : !location)}>
            {pending ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <SendHorizontal className="size-4" aria-hidden />}
          </button>
        </>
      )}
      {away && <AwayDialog {...away} pending={pending} onCancel={() => setAway(null)} onSubmit={submit} />}
    </section>
  );
}

function AwayDialog({ distanceKm, usualPlace, pending, onCancel, onSubmit }: {
  distanceKm: string; usualPlace: string; pending: boolean; onCancel: () => void; onSubmit: (reason: string) => void;
}) {
  const [reason, setReason] = useState('');
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} onClose={onCancel} aria-labelledby="away-title" className="m-auto mb-3 w-[min(28rem,calc(100vw-1.5rem))] rounded-2xl p-5 shadow-xl sm:mb-auto backdrop:bg-black/50">
      <h2 id="away-title" className="flex items-center gap-2 font-bold"><MapPin className="size-5 text-red-600" aria-hidden />Different location</h2>
      <p className="mt-2 text-sm text-gray-700">You are about <b>{distanceKm} km</b> away from the place you usually report from (<span className="text-gray-500">{usualPlace}</span>). Please explain why.</p>
      <textarea className="input mt-3" rows={3} maxLength={500} autoFocus aria-label="Reason" placeholder="Why are you at a different location? (e.g. client site visit, travel, working from home)" value={reason} onChange={(e) => setReason(e.target.value)} />
      <p className="mt-1 text-xs text-gray-600">Your CEO, COO and Admin can see this explanation.</p>
      <div className="mt-4 flex gap-2">
        <button type="button" className="btn-light flex-1" onClick={onCancel} disabled={pending}>Cancel</button>
        <button type="button" className="btn flex-1" onClick={() => onSubmit(reason)} disabled={pending || reason.trim().length < 5}>{pending ? 'Sending…' : 'Submit report'}</button>
      </div>
    </dialog>
  );
}
