'use client';

import { X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';

/** A dialog that is part of the address: closing it goes to `back`. */
export function Popup({ back, label, children }: { back: string; label: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  useEffect(() => { if (!ref.current?.open) ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} aria-label={label} onClose={(e) => { if (e.target === ref.current) router.replace(back, { scroll: false }); /* not for a dialog inside it */ }} onClick={(e) => { if (e.target === ref.current) ref.current.close(); }}
      className="m-auto max-h-[90dvh] w-[min(36rem,calc(100vw-1.5rem))] rounded-2xl shadow-xl backdrop:bg-black/50">
      <div className="p-4 sm:p-5"><button className="float-right -mt-3 -mr-3 p-3" aria-label="Close" onClick={() => ref.current?.close()}><X className="size-5" aria-hidden /></button>{children}</div>
    </dialog>
  );
}
