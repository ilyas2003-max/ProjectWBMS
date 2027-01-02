'use client';

import { Download, FileSpreadsheet } from 'lucide-react';
import { useRef, useState, useTransition } from 'react';
import { importClientsAction } from '@/app/actions.ts';
import { FormError } from '@/components/form-bits.tsx';
import { CountrySelect } from '@/components/country-select.tsx';
import { codeOf, splitPhone } from '@/lib/countries.ts';
import { readClientSheet, type SheetRow } from '@/lib/client-sheet.ts';
import type { ImportResult } from '@/server/clients.ts';

/** At once: each has a list of all countries. */
const STEP = 50;
const count = (n: number) => `${n} client${n === 1 ? '' : 's'}`;
type Checked = { file: string; rows: SheetRow[]; result: Extract<ImportResult, { ok: true }>; saved: boolean };

async function readFile(file: File): Promise<SheetRow[]> {
  if (!/\.xlsx$/i.test(file.name)) throw new Error('Choose an Excel file that ends in .xlsx. In Excel: File > Save As > Excel Workbook.');
  if (file.size > 5e6) throw new Error('This file is too big. Keep only the client names and phone numbers in it.');
  const { readSheet } = await import('read-excel-file/universal-single-thread');
  const cells = await readSheet(file).catch(() => { throw new Error('This file could not be read. Save it again in Excel as .xlsx and try once more.'); });
  const r = readClientSheet(cells);
  if (!r.ok) throw new Error(r.error);
  return r.rows;
}

/** Adds many clients from an Excel file. Shows first what will be added and what will not. */
export function ClientUpload() {
  const input = useRef<HTMLInputElement>(null);
  const [checked, setChecked] = useState<Checked | null>(null);
  const [error, setError] = useState('');
  const [pending, start] = useTransition();
  const [shown, setShown] = useState(STEP);
  /** Chosen by hand, for countries that share a code. */
  const [chosen, setChosen] = useState<Record<number, string>>({});

  const send = async (file: string, rows: SheetRow[], save: boolean) => {
    const result = await importClientsAction(rows, save).catch(() => ({ ok: false as const, error: `${save ? 'Not saved' : 'Not checked'}. Check your internet and try again.` }));
    if (result.ok) setChecked({ file, rows, result, saved: save }); else setError(result.error);
  };
  const choose = (file: File) => start(async () => {
    setError('');
    setChecked(null);
    setShown(STEP);
    setChosen({});
    try { await send(file.name, await readFile(file), false); } catch (e) { setError((e as Error).message); }
  });
  const change = (row: number, country: string, rest: string) => start(async () => {
    setError('');
    setChosen((c) => ({ ...c, [row]: country }));
    await send(checked!.file, checked!.rows.map((r) => (r.row === row ? { ...r, phone: `+${codeOf(country)} ${rest}` } : r)), false);
  });
  const phone = (row: number, name: string, number: string) => {
    const { country, rest } = splitPhone(number);
    return (
      <div className="flex items-center gap-2">
        <CountrySelect label={`Country code of ${name}`} disabled={pending} value={chosen[row] && codeOf(chosen[row]) === codeOf(country) ? chosen[row] : country} onChange={(c) => change(row, c, rest)} />
        <span className="w-28 text-sm text-gray-600 tabular-nums">{rest}</span>
      </div>
    );
  };
  const { added = [], skipped = [] } = checked?.result ?? {};
  /** With a list to correct the code; the first ones only, like above. */
  const wrong = new Set(skipped.filter((s) => s.wrongPhone).slice(0, STEP).map((s) => s.row));
  return (
    <section aria-label="Upload clients from Excel" className="p-3">
      <h3 className="text-sm font-semibold">Add many clients from Excel</h3>
      <p className="mt-1 text-xs text-gray-600">Download the template, fill in names and phone numbers, then upload it. For numbers outside India, write the country code too, for example +971 50 123 4567. It is selected by itself.</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <a className="btn-light" href="/reports/client-template" download><Download className="size-4" aria-hidden />Template</a>
        <button type="button" className={checked && !checked.saved && added.length ? 'btn-light' : 'btn'} disabled={pending} onClick={() => input.current?.click()}><FileSpreadsheet className="size-4" aria-hidden />{pending && !checked ? 'Checking…' : 'Upload Excel'}</button>
        <input ref={input} type="file" hidden aria-label="Excel file with clients" accept=".xlsx" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) choose(f); }} />
      </div>
      <FormError text={error} />
      {checked && (
        <div className="mt-3 text-sm">
          <p className="text-xs wrap-anywhere text-gray-600">{checked.file}</p>
          <p role="status" className={`font-semibold ${checked.saved ? 'text-green-800' : ''}`}>{checked.saved ? `${count(added.length)} added.` : added.length ? `${count(added.length)} ready to add` : 'Nothing new to add.'}</p>
          {!checked.saved && !!added.length && <>
            <ul className="mt-1 max-h-96 divide-y divide-gray-200 overflow-y-auto">{added.slice(0, shown).map((a) => <li key={a.row} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2"><span className="min-w-0 wrap-anywhere">{a.name}</span>{phone(a.row, a.name, a.phone)}</li>)}</ul>
            {added.length > shown && <button type="button" className="tap mt-1 text-xs font-semibold underline" onClick={() => setShown((n) => n + STEP)}>Show more ({added.length - shown} left)</button>}
          </>}
          {!!skipped.length && <div className="mt-2">
            <p className="font-semibold text-red-600">{count(skipped.length)} {checked.saved ? 'not added' : 'will not be added'}</p>
            <ul className="mt-1 max-h-72 divide-y divide-gray-200 overflow-y-auto text-xs">{skipped.map((s) => <li key={s.row} className="py-1.5 wrap-anywhere">Row {s.row}{s.name && ` · ${s.name}`}: <span className="text-gray-600">{s.reason}</span>{!checked.saved && s.wrongPhone && wrong.has(s.row) && <div className="mt-1">{phone(s.row, s.name, s.wrongPhone)}</div>}</li>)}</ul>
          </div>}
          {!checked.saved && !!added.length && <div className="mt-3 flex gap-2">
            <button type="button" className="btn-light" disabled={pending} onClick={() => setChecked(null)}>Cancel</button>
            <button type="button" className="btn flex-1" disabled={pending} onClick={() => start(async () => { setError(''); await send(checked.file, checked.rows, true); })}>{pending ? 'Adding…' : `Add ${count(added.length)}`}</button>
          </div>}
        </div>
      )}
    </section>
  );
}
