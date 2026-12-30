import type { FileRef } from '@/lib/work.ts';

export function FileLinks({ files }: { files: FileRef[] }) {
  if (!files.length) return null;
  return (
    <ul className="mt-2 flex flex-wrap gap-2">
      {files.map((f) => (
        <li key={f.id}>
          {f.mime.startsWith('audio/') ? <audio controls preload="none" src={`/files/${f.id}`} aria-label={f.name} className="h-10 max-w-full" /> : (
            <a href={`/files/${f.id}`} target="_blank" rel="noreferrer" className="block text-xs font-semibold underline">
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
