/** The From and To fields of "Custom", inside a filter form. On phones the button goes below, so both dates fit. */
export function DateRange({ from, to, max, half }: { from: string; to: string; max: string; half?: boolean }) {
  const field = `min-w-0 sm:flex-1 ${half ? '' : 'sm:flex-none'}`;
  return (
    <div className="grid w-full grid-cols-2 items-end gap-2 sm:flex sm:w-auto">
      <label className={field}><span className="label">From</span><input className="input px-2" type="date" name="from" defaultValue={from} max={max} /></label>
      <label className={field}><span className="label">To</span><input className="input px-2" type="date" name="to" defaultValue={to} max={max} /></label>
      <button className="btn-light max-sm:col-span-2">Show</button>
    </div>
  );
}
