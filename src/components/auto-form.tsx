'use client';

import Form from 'next/form';

/** A filter form that applies a list as soon as it is changed. Typed dates wait for the button. */
export function AutoForm({ action, className, children }: { action: string; className?: string; children: React.ReactNode }) {
  return (
    <Form action={action} scroll={false} className={className} onChange={(e) => {
      if (e.target instanceof HTMLSelectElement) e.currentTarget.requestSubmit();
    }}>{children}</Form>
  );
}
