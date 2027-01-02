export const ROLES = ['ceo', 'coo', 'admin', 'finance', 'manager', 'sales', 'staff'] as const;
export type Role = (typeof ROLES)[number];
export const ROLE_NAME: Record<Role, string> = {
  ceo: 'CEO', coo: 'COO', admin: 'Admin', finance: 'Finance', manager: 'Manager', sales: 'Sales', staff: 'Staff',
};

/** The signed-in person. */
export type Viewer = { id: string; name: string; role: Role; departmentId: string | null };
type Person = { id: string; departmentId: string | null };

export const isTop = (r: Role) => r === 'ceo' || r === 'coo' || r === 'admin';
export const seesEveryone = (r: Role) => isTop(r) || r === 'finance';
export const seesTeam = (r: Role) => seesEveryone(r) || r === 'manager';

export function canSee(v: Viewer, p: Person): boolean {
  if (v.id === p.id || seesEveryone(v.role)) return true;
  return v.role === 'manager' && v.departmentId !== null && v.departmentId === p.departmentId;
}

export const seesLocationFlag = (r: Role) => isTop(r);
/** The private note in a daily report: its writer, the CEO and Admin. Not the COO, Finance or managers. */
export const seesReportNote = (v: Viewer, staffId: string) => v.role === 'ceo' || v.role === 'admin' || v.id === staffId;
const reviewsAttendance = (r: Role) => r === 'finance' || r === 'ceo' || r === 'coo';
export const canVerify = (v: Viewer, staffId: string) => reviewsAttendance(v.role) && v.id !== staffId;
export const canUseComments = (v: Viewer, staffId: string) => reviewsAttendance(v.role) || v.id === staffId;

/** Other people's expenses, bills and advances. Finance needs them to decide advances and for the accounts. Everyone else, managers and the COO too, sees only their own. */
export const seesMoney = (r: Role) => r === 'ceo' || r === 'admin' || r === 'finance';
/** Finance and the CEO decide advances. Admin sees them but cannot decide them. */
export const canDecideAdvance = (v: Viewer, staffId: string) => (v.role === 'finance' || v.role === 'ceo') && v.id !== staffId;
/** The CEO does not send daily reports. */
export const sendsReports = (r: Role) => r !== 'ceo';
export const canRecordVoice = (r: Role) => r === 'ceo';

/** Accounts, departments and report times. A CEO's account is for a CEO only: see mayManageCeo in server/people.ts. */
export const managesStaff = (r: Role) => isTop(r);
/** The CEO deletes anything. Admin deletes only accounts, not even own tasks or expenses. Everyone else only what is theirs. */
export const deletesAnything = (r: Role) => r === 'ceo';
export const deletesOwn = (r: Role) => r !== 'admin';
export const deletesStaff = (r: Role) => r === 'admin' || r === 'ceo';
export const seesExpenseOverview = (r: Role) => r === 'admin' || r === 'ceo';
/** The accounts page: advances against expenses, for everyone. */
export const seesAccounts = (r: Role) => r === 'finance' || r === 'ceo';
/** Gets the message that a task is completed for every task, not only for the ones they gave. */
export const toldOfEveryTask = (r: Role) => r === 'ceo';
export const seesTaskUpdates = (r: Role) => r === 'admin' || r === 'ceo';
export const seesLogins = (r: Role) => r === 'admin' || r === 'ceo';

export const homeFor = (r: Role) => (r === 'admin' ? '/staff' : isTop(r) ? '/team' : '/report');
