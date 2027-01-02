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
    const names = heads.map((h, i) => ({ h, i })).filter(({ h, i }) => i !== phone && /name|client|customer/.test(h));
    const name = (names.find(({ h }) => /(client|customer).*name|^name$/.test(h)) ?? names[0])?.i ?? -1;
    if (phone < 0 || name < 0) continue;
    const rows = cells.slice(at + 1).map((r, i) => ({ row: at + i + 2, name: text(r[name]), phone: text(r[phone]) })).filter((r) => r.name || r.phone);
    if (!rows.length) return { ok: false, error: 'There are no clients below the headings in this file.' };
    if (rows.length > MAX_CLIENT_ROWS) return { ok: false, error: `This file has ${rows.length} clients. Upload at most ${MAX_CLIENT_ROWS} at a time.` };
    return { ok: true, rows };
  }
  return { ok: false, error: `The first row needs the headings "${SHEET_HEADERS[0]}" and "${SHEET_HEADERS[1]}". Download the template to see how.` };
}

/** Excel drops the + of a number typed as +971501234567. Only the 12 digits of the UAE and Saudi Arabia cannot be a mistyped Indian number. */
export const sheetPhone = (v: string) => {
  const digits = v.replace(/[\s-]/g, '');
  return /^00[1-9]/.test(digits) ? `+${digits.slice(2)}` : /^(971|966)\d{9}$/.test(digits) ? `+${digits}` : v;
};
