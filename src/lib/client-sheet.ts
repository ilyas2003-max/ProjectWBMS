import { readCountry, worldPhone } from './countries.ts';

/** One line of an uploaded client list. row is its number in Excel. */
export type SheetRow = { row: number; name: string; phone: string };
export const MAX_CLIENT_ROWS = 2000;
export const MAX_CLIENT_NAME = 100;
export const SHEET_HEADERS = ['Client name', 'Phone number'] as const;

const text = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim().replace(/\s+/g, ' '));

/** Finds the two columns by their headings, in any order and below a title, and leaves out empty lines. */
export function readClientSheet(cells: readonly (readonly unknown[])[]): { ok: true; rows: SheetRow[] } | { ok: false; error: string } {
  for (let at = 0; at < Math.min(cells.length, 10); at++) {
    const heads = cells[at].map((c) => text(c).toLowerCase());
    const phone = heads.findIndex((h) => /phone|mobile|whatsapp|contact (no|num)/.test(h));
    const country = heads.findIndex((h, i) => i !== phone && /country|isd|dial|^code$/.test(h));
    const names = heads.map((h, i) => ({ h, i })).filter(({ h, i }) => i !== phone && i !== country && /name|client|customer/.test(h));
    const name = (names.find(({ h }) => /(client|customer).*name|^name$/.test(h)) ?? names[0])?.i ?? -1;
    if (phone < 0 || name < 0) continue;
    const rows = cells.slice(at + 1).map((r, i) => ({ row: at + i + 2, name: text(r[name]), phone: withCountry(text(r[phone]), text(r[country])) })).filter((r) => r.name || r.phone);
    if (!rows.length) return { ok: false, error: 'There are no clients below the headings in this file.' };
    if (rows.length > MAX_CLIENT_ROWS) return { ok: false, error: `This file has ${rows.length} clients. Upload at most ${MAX_CLIENT_ROWS} at a time.` };
    return { ok: true, rows };
  }
  return { ok: false, error: `The first row needs the headings "${SHEET_HEADERS[0]}" and "${SHEET_HEADERS[1]}". Download the template to see how.` };
}

/**
 * The number with its + back. Excel drops it from +971501234567, and some write 00 instead. Ten digits stay Indian, and so do
 * eleven that start like an Indian mobile number, unless they start like the Gulf numbers of that length.
 */
export function sheetPhone(v: string): string {
  const digits = v.replace(/[\s()./-]/g, '');
  if (/^00[1-9]\d+$/.test(digits)) return `+${digits.slice(2)}`;
  if (!/^[1-9]\d{10,14}$/.test(digits) || worldPhone(digits)) return v;
  return (digits.length > 11 || /^[1-5]|^(965|968|973|974)/.test(digits)) && worldPhone(`+${digits}`) ? `+${digits}` : v;
}

/** A country column of its own counts when the number has no code yet. */
function withCountry(phone: string, country: string): string {
  const code = readCountry(country);
  if (!code || !phone || phone.startsWith('+') || phone.startsWith('00')) return phone;
  const digits = phone.replace(/\D/g, '');
  const inside = digits.length > 10 && digits.startsWith(code) && worldPhone(`+${digits}`); // the code is already in the number
  return inside ? `+${digits}` : `+${code} ${phone}`;
}
