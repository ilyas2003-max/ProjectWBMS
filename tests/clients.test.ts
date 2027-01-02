import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readSheet } from 'read-excel-file/universal-single-thread';
import writeXlsxFile from 'write-excel-file/node';
import { openLocal } from '../src/db/local.ts';
import { clients } from '../src/db/schema.ts';
import { splitPhone, worldPhone } from '../src/lib/countries.ts';
import { readClientSheet, sheetPhone } from '../src/lib/client-sheet.ts';
import type { Role, Viewer } from '../src/lib/roles.ts';
import { importClients } from '../src/server/clients.ts';
import { clientTemplate } from '../src/server/excel.ts';

const as = (role: Role): Viewer => ({ id: 'x', name: 'X', role, departmentId: null });
const conn = openLocal(null);
beforeAll(async () => {
  await conn.migrate();
  await conn.db.insert(clients).values([{ name: 'Nasar', phone: '9876500001' }, { name: 'Old Client', phone: null }]);
});
afterAll(() => conn.close());

const open = async (buffer: Buffer) => readClientSheet(await readSheet(new Blob([new Uint8Array(buffer)])));

describe('country codes', () => {
  it('finds the country of a number from Excel', () => {
    const at = (v: string) => { const { country, rest } = splitPhone(sheetPhone(v)); return `${country} ${rest}`; };
    expect(['9876543210', '919876543210', '+91 98765 43210', '09876543210', '+971 50 123 4567', '971501234567', '00971501234567', '+9710501234567', '96551234567', '447911123456', '12025550123', '+39 06 1234567'].map(at)).toEqual([
      'India 9876543210', 'India 9876543210', 'India 9876543210', 'India 9876543210', 'United Arab Emirates 501234567', 'United Arab Emirates 501234567', 'United Arab Emirates 501234567',
      'United Arab Emirates 501234567', 'Kuwait 51234567', 'United Kingdom 7911123456', 'United States 2025550123', 'Italy 061234567']);
    expect(['98765432101', '12345', 'abc'].map(at)).toEqual([' 98765432101', ' 12345', ' abc']); // mistyped: not guessed
  });
  it('reads a country column of its own', () => {
    const r = readClientSheet([['Name', 'Country code', 'Phone'], ['A', '+971', 501234567], ['B', 'UAE', '0501234567'], ['C', 'Qatar', 97433123456], ['D', 91, 9876543210], ['E', null, '9876543211'], ['F', 971, '+966501234567']]);
    expect(r.ok && r.rows.map((x) => worldPhone(sheetPhone(x.phone)))).toEqual(['+971501234567', '+971501234567', '+97433123456', '9876543210', '9876543211', '+966501234567']);
  });
});

describe('client list from Excel', () => {
  it('reads a real Excel file, with a title, other columns and numbers as numbers', async () => {
    const t = (value: string) => ({ type: String, value });
    const r = await open(await writeXlsxFile([
      [t('Our clients')], [], [t('No'), t('Mobile No'), t('Customer Name'), t('Place')],
      [{ type: Number, value: 1 }, { type: Number, value: 9876543210 }, t('  Asha   Stores '), t('Kochi')], [],
      [{ type: Number, value: 2 }, t('+971 50 123 4567'), t('Gulf Trading'), null],
    ]).toBuffer());
    expect(r).toEqual({ ok: true, rows: [{ row: 4, name: 'Asha Stores', phone: '9876543210' }, { row: 6, name: 'Gulf Trading', phone: '+971 50 123 4567' }] });
  });
  it('explains a file without headings, and the empty template', async () => {
    expect(readClientSheet([['Asha', 9876543210]])).toMatchObject({ ok: false, error: expect.stringContaining('headings') });
    expect(readClientSheet([])).toMatchObject({ ok: false });
    expect(await open(await clientTemplate())).toMatchObject({ ok: false, error: expect.stringContaining('no clients below') });
  });
  it('adds the good lines once, and explains the others', async () => {
    const rows = [
      ['Asha Stores', '9876543210'], ['Gulf', '971501234567'], ['nasar', '9876500002'], ['Nasar 2', '+91 98765 00001'], ['OLD client', '9876500003'],
      ['', '9876500004'], ['No Phone', ''], ['Short', '12345'], ['ASHA stores', '9876500005'], ['Twin', '09876543210'],
    ].map(([name, phone], i) => ({ row: i + 2, name, phone }));
    const before = await conn.db.$count(clients);
    const check = await importClients(conn.db, as('admin'), rows, false);
    expect(await conn.db.$count(clients)).toBe(before);
    if (!check.ok) throw new Error(check.error);
    expect(check.added).toEqual([{ row: 2, name: 'Asha Stores', phone: '9876543210' }, { row: 3, name: 'Gulf', phone: '+971501234567' }]);
    expect(check.skipped.map((s) => s.reason)).toEqual(['already a client', 'phone number already saved for Nasar', 'already a client', 'no name', 'no phone number',
      expect.stringContaining('12345 is not correct'), 'same name as row 2', 'same phone number as row 2']);
    expect(await importClients(conn.db, as('admin'), rows, true)).toEqual(check);
    expect(await conn.db.$count(clients)).toBe(before + 2);
    expect(await importClients(conn.db, as('ceo'), rows, true)).toMatchObject({ ok: true, added: [] });
  });
  it('adds 2000 at once', async () => {
    const rows = Array.from({ length: 2000 }, (_, i) => ({ row: i + 2, name: `Bulk ${i}`, phone: String(7000000000 + i) }));
    expect(await importClients(conn.db, as('coo'), rows, true)).toMatchObject({ ok: true, skipped: [], added: { length: 2000 } });
  });
  it('is only for the CEO, COO and Admin', async () => {
    for (const r of ['finance', 'manager', 'sales', 'staff'] as const) expect(await importClients(conn.db, as(r), [{ row: 2, name: 'No', phone: '9876511111' }], true)).toMatchObject({ ok: false });
  });
});
