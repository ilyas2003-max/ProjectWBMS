/** What was typed in a search box, from the address. */
export const readSearch = (v: string | string[] | undefined) => (typeof v === 'string' ? v.trim().slice(0, 100) : '');

const plain = (v: string) => v.toLocaleLowerCase('en-IN').normalize('NFKD').replace(/\p{M}/gu, '');
/** Every word must be somewhere in the fields, in any order. An empty search finds everything. */
export function found(search: string, fields: (string | null | undefined)[]): boolean {
  const all = plain(fields.filter(Boolean).join('\n'));
  return plain(search).split(/\s+/).filter(Boolean).every((w) => all.includes(w));
}
