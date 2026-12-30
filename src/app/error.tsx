'use client';

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="mx-auto max-w-md px-4 py-20 text-center">
      <h1 className="text-xl font-bold">Something went wrong</h1>
      <p className="mt-2 mb-6 text-sm text-gray-600">Your last change may not be saved. Try again, and tell your admin if it keeps happening.</p>
      <button className="btn" onClick={reset}>Try again</button>
    </main>
  );
}
