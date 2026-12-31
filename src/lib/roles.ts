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
const reviewsAttendance = (r: Role) => r === 'finance' || r === 'ceo' || r === 'coo';
export const canVerify = (v: Viewer, staffId: string) => reviewsAttendance(v.role) && v.id !== staffId;
export const canUseComments = (v: Viewer, staffId: string) => reviewsAttendance(v.role) || v.id === staffId;

/** Finance, CEO and COO decide advances. Admin sees them in the reports but cannot decide them. */
export const seesAdvances = (r: Role) => reviewsAttendance(r) || r === 'admin';
export const canDecideAdvance = (v: Viewer, staffId: string) => reviewsAttendance(v.role) && v.id !== staffId;
/** Gives one task to several people and departments at once. */
export const assignsMany = (r: Role) => r === 'ceo' || r === 'admin';
/** The CEO does not send daily reports. */
export const sendsReports = (r: Role) => r !== 'ceo';
export const canRecordVoice = (r: Role) => r === 'ceo' || r === 'coo';

/** Admin, CEO and COO have the same rights here: every account, theirs included, departments and report times. */
export const managesStaff = (r: Role) => isTop(r);
export const seesLogins = (r: Role) => r === 'admin' || r === 'ceo';

export const homeFor = (r: Role) => (r === 'admin' ? '/staff' : isTop(r) ? '/team' : '/report');
