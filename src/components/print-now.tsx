'use client';

import { useEffect } from 'react';

export function PrintNow() {
  useEffect(() => { const t = setTimeout(() => window.print(), 300); return () => clearTimeout(t); }, []);
  return <p className="mb-4 print:hidden"><button className="btn" onClick={() => window.print()}>Save as PDF or print</button> <span className="text-sm text-gray-600">Choose &quot;Save as PDF&quot; as the printer.</span></p>;
}
