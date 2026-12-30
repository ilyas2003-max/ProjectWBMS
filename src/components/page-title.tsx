/** The first line of every page: its name on the left, dates or a button on the right. */
export function PageTitle({ title, note, children }: { title: string; note?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="mb-4 flex min-h-8 flex-wrap items-start justify-between gap-x-4 gap-y-2">
      <div className="min-w-0"><h1 className="text-xl leading-8 font-bold">{title}</h1>{note && <div className="text-xs text-gray-600">{note}</div>}</div>
      {/* As tall as the title, so the two are centred on one line. A button may be taller without moving the title. */}
      {children && <div className="flex min-h-8 items-center max-sm:has-[.btn-light]:w-full sm:-my-1 sm:min-h-10">{children}</div>}
    </div>
  );
}
