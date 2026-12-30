import { headNames, type Heads } from '@/server/people.ts';

export const HeadBadge = () => <span className="inline-block rounded-full bg-blue-100 px-2 text-[11px] font-semibold whitespace-nowrap text-blue-800">Head of Department</span>;

/** "Sales · Head: Name", or "Sales" with a badge for the head. */
export function Department({ person, name, heads }: { person: { id: string; departmentId: string | null }; name: string | null; heads: Heads }) {
  if (!name) return <>No department</>;
  if (heads.get(person.departmentId ?? '')?.some((h) => h.id === person.id)) {
    return <>{name} <HeadBadge /></>;
  }
  const names = headNames(heads, person.departmentId);
  return <>{name}{names && ` · Head: ${names}`}</>;
}
