/** The private note of a report. It arrives empty for anyone who may not read it. */
export function ReportNote({ text }: { text: string }) {
  if (!text) return null;
  return (
    <div className="mt-2 rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-2 text-xs text-amber-950">
      <p className="font-bold">Notes</p><p className="mt-0.5 wrap-anywhere whitespace-pre-wrap">{text}</p>
    </div>
  );
}
