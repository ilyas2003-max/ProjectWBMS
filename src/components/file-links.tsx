import type { FileRef } from '@/lib/work.ts';

/** The Before and After photos of an expense, side by side. */
export function BeforeAfter({ before, after }: { before: FileRef | null; after: FileRef | null }) {
  if (!before && !after) return null;
  return (
    <div className="flex basis-full gap-3">
      {([['Before', before], ['After', after]] as const).map(([label, f]) => f && (
        <div key={label}><span className="block text-[11px] text-gray-500">{label}</span><div className="-mt-1.5"><FileLinks files={[{ ...f, name: `${label} photo` }]} /></div></div>
      ))}
    </div>
  );
}

export function FileLinks({ files }: { files: FileRef[] }) {
  if (!files.length) return null;
  return (
    <ul className="mt-2 flex flex-wrap gap-2">
      {files.map((f) => (
        <li key={f.id}>
          {f.mime.startsWith('audio/') ? <audio controls preload="none" src={`/files/${f.id}`} aria-label={f.name} className="h-10 max-w-full" /> : (
            <a href={`/files/${f.id}`} target="_blank" rel="noreferrer" className="tap block max-w-full text-xs font-semibold wrap-anywhere underline">
              {f.mime.startsWith('image/')
                // eslint-disable-next-line @next/next/no-img-element -- private file, only served to the signed-in person
                ? <img src={`/files/${f.id}`} alt={f.name} loading="lazy" className="size-16 rounded-lg border border-gray-200 object-cover" /> : f.name}
            </a>
          )}
        </li>
      ))}
    </ul>
  );
}
