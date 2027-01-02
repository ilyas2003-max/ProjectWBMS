'use client';

import { LoaderCircle, MapPin, SendHorizontal } from 'lucide-react';
import { useEffect, useRef, useState, useTransition } from 'react';
import { placeNameAction, submitReportAction } from '@/app/actions.ts';
import { ClientPicker } from '@/components/client-picker.tsx';
import { FileLinks } from '@/components/file-links.tsx';
import { Place } from '@/components/place.tsx';
import { CameraPicker, FilePicker } from '@/components/files.tsx';
import { SLOT_NAME, type ReportStatus, type Slot } from '@/lib/rules.ts';
import type { FileRef } from '@/lib/work.ts';
import type { Client, ClientChoice } from '@/server/clients.ts';

const HINT: Record<Slot, string> = {
  morning: "Today's work plan and targets", afternoon: 'Work progress and challenges',
  closing: "Completed work, pending tasks and tomorrow's plan",
};
type Location = { lat: number; lng: number; accuracyM: number };
type Props = {
  slot: Slot; savedText: string; savedNote: string; clients: Client[]; savedClients: string[]; photos: FileRef[]; place: string; spot: { lat: number; lng: number; accuracyM: number | null } | null; status: ReportStatus; sentAt: string | null; limit: string;
  /** Not sent, and it can no longer be. */
  closed: boolean;
};

/** A location added longer ago than this is looked for again when the report is sent: the person may have moved. */
const FRESH_MS = 10 * 60_000;

const position = (options: PositionOptions) => new Promise<Location>((ok, fail) => navigator.geolocation.getCurrentPosition(
  ({ coords: c }) => ok({ lat: c.latitude, lng: c.longitude, accuracyM: c.accuracy }), fail, options,
));
/** GPS first. Indoors and on computers that often finds nothing, so then the place the network knows, which is less exact. */
async function locate(): Promise<Location> {
  if (!window.isSecureContext) throw new Error('The browser shares your location only on a secure address. Open the app with https:// and try again.');
  if (!navigator.geolocation) throw new Error('This browser cannot share a location.');
  const blocked = (e: unknown) => (e as GeolocationPositionError).code === 1;
  try {
    return await position({ enableHighAccuracy: true, timeout: 12_000, maximumAge: 60_000 })
      .catch((e) => { if (blocked(e)) throw e; return position({ enableHighAccuracy: false, timeout: 15_000, maximumAge: 300_000 }); });
  } catch (e) {
    throw new Error(blocked(e) ? 'Location is blocked. Allow it for this site in your browser settings, then try again.'
      : 'Your location was not found. Turn on Location (GPS) and the internet on this device, then try again.');
  }
}

export function SlotForm({ slot, savedText, savedNote, clients, savedClients, photos, place, spot, status, sentAt, limit, closed }: Props) {
  const [text, setText] = useState(savedText);
  const [note, setNote] = useState(savedNote);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState('');
  /** Kept while the reason for another place is written, so it is not looked for twice. */
  const here = useRef<Location | undefined>(undefined);
  /** Added with the button. */
  const [spotted, setSpotted] = useState<(Location & { place: string; at: number }) | null>(null);
  const [away, setAway] = useState<{ distanceKm: string; usualPlace: string } | null>(null);
  /** null: not touched, so an edit keeps what was saved. */
  const [choice, setChoice] = useState<ClientChoice | null>(null);
  const [photo, setPhoto] = useState<FileRef[]>([]);
  const [file, setFile] = useState<FileRef[]>([]);
  const added = [...photo, ...file];
  /** Still on their way: the report waits for them. */
  const [sending, setSending] = useState({ photo: false, file: false });
  const [round, setRound] = useState(0);
  const [pending, start] = useTransition();
  const sent = sentAt !== null;
  /** The location comes first: nothing can be written before it is added. */
  const locked = !sent && !spotted;
  const changed = text.trim() !== savedText.trim() || note.trim() !== savedNote.trim() || choice !== null || added.length > 0;
  const name = `${SLOT_NAME[slot]} Report`;

  const addLocation = async () => {
    setError('');
    setLocating(true);
    try {
      const l = await locate();
      const coords = `${l.lat.toFixed(5)}, ${l.lng.toFixed(5)}`;
      setSpotted({ ...l, place: (await placeNameAction(l).catch(() => '')) || coords, at: Date.now() });
    } catch (e) { setError((e as Error).message); } finally { setLocating(false); }
  };

  /** A location added too long ago is found again when a report is first sent; an edit keeps the first one. */
  const submit = (reason?: string) => start(async () => {
    setError('');
    let location = reason !== undefined ? here.current
      : spotted && Date.now() - spotted.at < FRESH_MS ? { lat: spotted.lat, lng: spotted.lng, accuracyM: spotted.accuracyM } : undefined;
    if (!sent && !location) {
      setLocating(true);
      try { location = await locate(); } catch (e) { setAway(null); setError((e as Error).message); return; } finally { setLocating(false); }
    }
    here.current = location;
    try {
      const r = await submitReportAction({ slot, text, note, reason, location, clients: choice ?? undefined, photoIds: added.map((f) => f.id) });
      if (r.ok) { setAway(null); setChoice(null); setPhoto([]); setFile([]); setSpotted(null); setRound((n) => n + 1); }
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
    <section aria-label={name} className="grid items-start gap-3 p-4 sm:grid-cols-[180px_1fr_auto] sm:gap-4">
      <div>
        <h2 className="text-base leading-tight font-bold">{name}</h2>
        <p className={`mt-0.5 text-xs ${slot === 'morning' ? 'font-semibold text-red-600' : 'text-gray-600'}`}>Before {limit}</p>
        {sent && <p className={`mt-1 text-[11px] font-semibold ${sentColor}`}>Submitted ✓ {sentAt} · {onTime ? 'On time' : 'Late'}</p>}
        {!sent && status === 'missed' && <p className="mt-1 text-[11px] font-semibold text-gray-600">Missed</p>}
      </div>
      {!closed && (
        <>
          <div className="min-w-0">
            {!sent && <div className="mb-3">
              <span className="label">Location <span className="text-red-600">(required)</span></span>
              <button type="button" className={spotted ? 'chip' : 'btn'} onClick={addLocation} disabled={locating || pending}>
                {locating ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <MapPin className="size-4" strokeWidth={1.7} aria-hidden />}
                {locating ? 'Finding your location…' : spotted ? 'Update location' : 'Add location'}</button>
              {spotted && <div role="status"><Place place={spotted.place} lat={spotted.lat} lng={spotted.lng} accuracyM={spotted.accuracyM} className="text-gray-700" /></div>}
              {error && locked && <p role="alert" className="mt-2 text-sm font-medium text-red-600">{error}</p>}
            </div>}
            <fieldset disabled={locked} className={`min-w-0 ${locked ? 'pointer-events-none opacity-50' : ''}`}>
            <textarea aria-label={name} className={`input min-h-24 resize-y ${sent && onTime && slot === 'morning' ? 'text-blue-700' : ''}`} rows={3} maxLength={5000} placeholder={locked ? 'Add your location first' : HINT[slot]} value={text} onChange={(e) => setText(e.target.value)} />
            <div key={round} className="mt-2">
              <ClientPicker clients={clients} multiple initial={savedClients} onChange={setChoice} empty="No client" />
              {sent && spot && <Place place={place} {...spot} className="text-gray-700" />}
              <FileLinks files={photos} />
              <label className="mt-2 block"><span className="label">Notes</span>
                <textarea className="input resize-y" rows={2} maxLength={2000} placeholder="Write a private note" value={note} onChange={(e) => setNote(e.target.value)} /></label>
              <div className="mt-2 flex flex-wrap items-start gap-2">
                <CameraPicker name="photoIds" label="Open camera" onChange={setPhoto} onBusy={(b) => setSending((s) => ({ ...s, photo: b }))} />
                <FilePicker name="photoIds" label="Upload file" look="chip" multiple onChange={setFile} onBusy={(b) => setSending((s) => ({ ...s, file: b }))} />
              </div>
            </div>
            </fieldset>
            {error && !locked && <p role="alert" className="mt-2 text-sm font-medium text-red-600">{error}</p>}
          </div>
          <button type="button" className="btn w-full sm:size-10 sm:px-0" aria-label={`${sent ? 'Update' : 'Submit'} ${name}`} title={sent ? 'Update' : 'Submit'} onClick={() => submit()} disabled={pending || locating || locked || sending.photo || sending.file || !text.trim() || (sent && !changed)}>
            {pending ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <SendHorizontal className="size-4" aria-hidden />}
            <span className="sm:hidden">{pending ? 'Sending…' : sent ? 'Update report' : 'Submit report'}</span>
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
