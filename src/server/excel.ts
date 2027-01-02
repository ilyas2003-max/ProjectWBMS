import writeXlsxFile, { type SheetData } from 'write-excel-file/node';
import { SHEET_HEADERS } from '../lib/client-sheet.ts';
import type { Table } from './summary.ts';

/** One sheet per table. Text is always written as text, so nothing a person typed can run as a formula. */
export async function toExcel(tables: Table[], title: string): Promise<Buffer> {
  return writeXlsxFile(tables.map((t) => {
    const data: SheetData = [
      [{ value: `DWMS ${t.name}: ${title}`, fontWeight: 'bold' }], [],
      t.columns.map((c) => ({ value: c.name, fontWeight: 'bold' as const, backgroundColor: '#eeeeee' as const })),
      ...t.rows.map((r) => r.cells.map((c, i) => (typeof c === 'number'
        ? { type: Number, value: c, format: t.columns[i].money ? '#,##0.00' : '0' } : { type: String, value: c }))),
    ];
    const width = (i: number) => Math.min(50, Math.max(10, t.columns[i].name.length + 2, ...t.rows.map((r) => String(r.cells[i]).length + 2)));
    return { data, sheet: t.name, columns: t.columns.map((_, i) => ({ width: width(i) })), stickyRowsCount: 3 };
  })).toBuffer();
}

/** An empty client list to fill in. The cells are text, so Excel keeps the + and the zeros of a phone number. */
export async function clientTemplate(): Promise<Buffer> {
  const data: SheetData = [
    SHEET_HEADERS.map((value) => ({ value, fontWeight: 'bold' as const, backgroundColor: '#eeeeee' as const })),
    ...Array.from({ length: 500 }, () => SHEET_HEADERS.map(() => ({ type: String, value: '', format: '@' }))),
  ];
  return writeXlsxFile(data, { sheet: 'Clients', columns: [{ width: 36 }, { width: 24 }], stickyRowsCount: 1 }).toBuffer();
}
