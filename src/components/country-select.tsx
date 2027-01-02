import { codeOf, COMMON_COUNTRIES, OTHER_COUNTRIES } from '@/lib/countries.ts';

const OPTIONS = [COMMON_COUNTRIES, OTHER_COUNTRIES].map((list, i) => (
  <optgroup key={i} label={i ? 'All countries' : 'Common'} className="text-black">
    {list.map((c) => <option key={c.name} value={c.name} className="text-black">{c.name} (+{c.code})</option>)}
  </optgroup>
));

/** The list shows country names; the closed field has room only for the code, which is laid over it. An empty value: not known yet. */
export function CountrySelect({ value, onChange, label = 'Country code', disabled }: { value: string; onChange: (country: string) => void; label?: string; disabled?: boolean }) {
  return (
    <div className="relative w-24 shrink-0">
      <select className="input text-transparent" aria-label={label} title={value || undefined} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
        {!value && <option value="" disabled className="text-black">Choose the country</option>}
        {OPTIONS}
      </select>
      <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-base sm:text-sm" aria-hidden>{value ? `+${codeOf(value)}` : 'Code'}</span>
    </div>
  );
}
