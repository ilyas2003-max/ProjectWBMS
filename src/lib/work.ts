export const PRIORITIES = ['high', 'medium', 'low'] as const;
export type Priority = (typeof PRIORITIES)[number];
export const PRIORITY_NAME: Record<Priority, string> = { high: 'High', medium: 'Medium', low: 'Low' };

export const TASK_STATUSES = ['pending', 'in_progress', 'completed', 'blocked'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export const TASK_STATUS_NAME: Record<TaskStatus, string> = {
  pending: 'Pending', in_progress: 'In progress', completed: 'Completed', blocked: 'Blocked',
};

export const CATEGORIES = ['client', 'factory', 'office', 'miscellaneous'] as const;
export const CATEGORY_NAME: Record<(typeof CATEGORIES)[number], string> = {
  client: 'Client related', factory: 'Factory related', office: 'Office related', miscellaneous: 'Miscellaneous related',
};
export const EXPENSE_TYPES = ['transport', 'food', 'purchase', 'fuel', 'accommodation', 'maintenance', 'other'] as const;
export const EXPENSE_TYPE_NAME: Record<(typeof EXPENSE_TYPES)[number], string> = {
  transport: 'Transport', food: 'Food', purchase: 'Purchase', fuel: 'Travel', accommodation: 'Accommodation',
  maintenance: 'Maintenance', other: 'Other',
};
export const ADVANCE_KINDS = ['salary', 'visit'] as const;
export const ADVANCE_KIND_NAME: Record<(typeof ADVANCE_KINDS)[number], string> = { salary: 'Salary advance', visit: 'Other advances' };
export const ADVANCE_STATUS_NAME = { pending: 'Pending', approved: 'Approved', rejected: 'Rejected' } as const;

/** "1,250.50" -> 125050 paise; null when it is not an amount from 0.01 to 1,00,00,000. */
export function parseAmount(v: string): number | null {
  const s = v.replace(/[,\s₹]/g, '');
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(s)) return null;
  const paise = Math.round(Number(s) * 100);
  return paise > 0 && paise <= 1_000_000_000 ? paise : null;
}
export const formatMoney = (paise: number) =>
  `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** One text box for a task: the first line is its title, the rest its details. A very long first line is cut and kept whole below. */
export function splitTask(text: string): { title: string; details: string } {
  const [first, ...rest] = text.trim().split(/\r?\n/);
  if (first.trim().length <= 300) return { title: first.trim(), details: rest.join('\n').trim() };
  return { title: `${first.slice(0, 299).trim()}…`, details: text.trim() };
}

export type FileRef = { id: string; name: string; mime: string };
export const MAX_FILE_MB = 8;
