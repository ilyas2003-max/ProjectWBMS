import { index, integer, primaryKey, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

const ROLE = ['ceo', 'coo', 'admin', 'finance', 'manager', 'sales', 'staff'] as const;
const SLOT = ['morning', 'afternoon', 'closing'] as const;
const ATTENDANCE = ['full', 'half', 'absent'] as const;
const PRIORITY = ['high', 'medium', 'low'] as const;
const TASK_STATUS = ['pending', 'in_progress', 'completed', 'blocked'] as const;
const EXPENSE_CATEGORY = ['client', 'factory', 'office', 'miscellaneous'] as const;
const EXPENSE_TYPE = ['transport', 'food', 'purchase', 'fuel', 'accommodation', 'maintenance', 'other'] as const;
const ADVANCE_KIND = ['salary', 'visit'] as const;
const ADVANCE_STATUS = ['pending', 'approved', 'rejected'] as const;
const FILE_KIND = ['task', 'voice', 'note', 'report', 'expense'] as const;
const LOGIN_KIND = ['login', 'logout', 'wrong_pin', 'locked'] as const;

/** Milliseconds since 1970, a Date in the code. */
const at = (name: string) => integer(name, { mode: 'timestamp_ms' });
const flag = (name: string) => integer(name, { mode: 'boolean' });
const newId = () => text('id').primaryKey().$defaultFn(() => crypto.randomUUID());
const idList = (name: string) => text(name, { mode: 'json' }).$type<string[]>();

export const departments = sqliteTable('departments', {
  id: newId(),
  name: text('name').notNull().unique(),
  active: flag('active').notNull().default(true),
});

export const staff = sqliteTable('staff', {
  id: newId(),
  name: text('name').notNull(),
  phone: text('phone').notNull().unique(),
  pinHash: text('pin_hash').notNull(),
  role: text('role', { enum: ROLE }).notNull(),
  departmentId: text('department_id').references(() => departments.id),
  active: flag('active').notNull().default(true),
  failedAttempts: integer('failed_attempts').notNull().default(0),
  lockedUntil: at('locked_until'),
  /** Moved forward every minute while the app is open on screen; set to now by a logout. */
  onlineUntil: at('online_until'),
  lastSeenAt: at('last_seen_at'),
  createdAt: at('created_at').notNull().$defaultFn(() => new Date()),
});

/** Only a hash of the cookie's token is kept, so a copy of the database cannot be used to sign in. */
export const sessions = sqliteTable('sessions', {
  tokenHash: text('token_hash').primaryKey(),
  staffId: text('staff_id').notNull().references(() => staff.id, { onDelete: 'cascade' }),
  expiresAt: at('expires_at').notNull(),
}, (t) => [index('sessions_staff').on(t.staffId)]);

/** Who logged in and out, and wrong PINs for real accounts. Tries while an account is locked are not kept, so guessing cannot fill the table. */
export const loginEvents = sqliteTable('login_events', {
  id: newId(),
  staffId: text('staff_id').notNull().references(() => staff.id, { onDelete: 'cascade' }),
  kind: text('kind', { enum: LOGIN_KIND }).notNull(),
  device: text('device').notNull(),
  at: at('at').notNull(),
}, (t) => [index('login_events_at').on(t.at), index('login_events_staff').on(t.staffId, t.at)]);

export const dailyReports = sqliteTable('daily_reports', {
  id: newId(),
  staffId: text('staff_id').notNull().references(() => staff.id),
  day: text('day').notNull(),
  slot: text('slot', { enum: SLOT }).notNull(),
  text: text('text').notNull(),
  /** First submit. Edits never change it, so an edit cannot make a report late or on time. */
  submittedAt: at('submitted_at').notNull(),
  updatedAt: at('updated_at').notNull(),
  lat: real('lat').notNull(),
  lng: real('lng').notNull(),
  accuracyM: real('accuracy_m'),
  place: text('place').notNull(),
  differentLocation: flag('different_location').notNull().default(false),
  distanceM: integer('distance_m'),
  usualPlace: text('usual_place'),
  locationReason: text('location_reason'),
  clientIds: idList('client_ids').notNull().$defaultFn(() => []),
}, (t) => [
  uniqueIndex('daily_reports_one_per_slot').on(t.staffId, t.day, t.slot),
  index('daily_reports_day').on(t.day),
]);

export const attendance = sqliteTable('attendance', {
  staffId: text('staff_id').notNull().references(() => staff.id),
  day: text('day').notNull(),
  status: text('status', { enum: ATTENDANCE }).notNull(),
  reason: text('reason').notNull(),
  verifiedBy: text('verified_by').references(() => staff.id),
  verifiedAt: at('verified_at'),
}, (t) => [primaryKey({ columns: [t.staffId, t.day] }), index('attendance_day').on(t.day)]);

export const attendanceComments = sqliteTable('attendance_comments', {
  id: newId(),
  staffId: text('staff_id').notNull().references(() => staff.id),
  day: text('day').notNull(),
  authorId: text('author_id').notNull().references(() => staff.id),
  text: text('text').notNull(),
  createdAt: at('created_at').notNull(),
}, (t) => [index('attendance_comments_day').on(t.staffId, t.day)]);

/** One row. Times are minutes after midnight in the company's time zone. */
export const settings = sqliteTable('settings', {
  id: integer('id').primaryKey().default(1),
  goLive: text('go_live').notNull(),
  attendanceCutoff: integer('attendance_cutoff').notNull().default(600),
  morningDeadline: integer('morning_deadline').notNull().default(780),
  afternoonDeadline: integer('afternoon_deadline').notNull().default(1080),
  closingDeadline: integer('closing_deadline').notNull().default(1320),
  /** Extra minutes before an afternoon or closing report is late. The morning attendance time has none. */
  lateGrace: integer('late_grace').notNull().default(0),
});

export const clients = sqliteTable('clients', {
  id: newId(),
  name: text('name').notNull().unique(),
  /** 10 digits. Clients added before phone numbers were asked for have none. */
  phone: text('phone').unique(),
  createdAt: at('created_at').notNull().$defaultFn(() => new Date()),
});

/** Uploaded first, then attached: kind and refId stay empty until the form it belongs to is saved. The content is kept in the file store, under the id. */
export const files = sqliteTable('files', {
  id: newId(),
  ownerId: text('owner_id').notNull().references(() => staff.id),
  name: text('name').notNull(),
  mime: text('mime').notNull(),
  kind: text('kind', { enum: FILE_KIND }),
  refId: text('ref_id'),
  createdAt: at('created_at').notNull(),
}, (t) => [index('files_ref').on(t.kind, t.refId)]);

/** Its targets: everyone, or any mix of people and departments. One task has one shared status, whoever it went to.
 * assignee_id and department_id are from when a task had one target; the lists hold those too, and only the lists are read. */
export const tasks = sqliteTable('tasks', {
  id: newId(),
  title: text('title').notNull(),
  details: text('details').notNull().default(''),
  priority: text('priority', { enum: PRIORITY }).notNull(),
  status: text('status', { enum: TASK_STATUS }).notNull().default('pending'),
  day: text('day').notNull(),
  dueDay: text('due_day'),
  remindAt: at('remind_at'),
  assigneeId: text('assignee_id').references(() => staff.id),
  departmentId: text('department_id').references(() => departments.id),
  everyone: flag('everyone').notNull().default(false),
  assigneeIds: idList('assignee_ids').notNull().default([]),
  departmentIds: idList('department_ids').notNull().default([]),
  clientIds: idList('client_ids').notNull().$defaultFn(() => []),
  createdBy: text('created_by').notNull().references(() => staff.id),
  createdAt: at('created_at').notNull(),
  completedDay: text('completed_day'),
}, (t) => [index('tasks_assignee').on(t.assigneeId), index('tasks_day').on(t.day)]);

export const taskNotes = sqliteTable('task_notes', {
  id: newId(),
  taskId: text('task_id').notNull().references(() => tasks.id, { onDelete: 'cascade' }),
  authorId: text('author_id').notNull().references(() => staff.id),
  text: text('text').notNull(),
  /** null: everyone who can see the task. Otherwise only these people and the author. */
  visibleTo: idList('visible_to'),
  createdAt: at('created_at').notNull(),
}, (t) => [index('task_notes_task').on(t.taskId)]);

export const expenses = sqliteTable('expenses', {
  id: newId(),
  staffId: text('staff_id').notNull().references(() => staff.id),
  day: text('day').notNull(),
  details: text('details').notNull(),
  amountPaise: integer('amount_paise').notNull(),
  category: text('category', { enum: EXPENSE_CATEGORY }).notNull(),
  type: text('type', { enum: EXPENSE_TYPE }).notNull(),
  clientId: text('client_id').references(() => clients.id),
  createdAt: at('created_at').notNull(),
}, (t) => [index('expenses_staff_day').on(t.staffId, t.day)]);

export const advances = sqliteTable('advances', {
  id: newId(),
  staffId: text('staff_id').notNull().references(() => staff.id),
  day: text('day').notNull(),
  kind: text('kind', { enum: ADVANCE_KIND }).notNull(),
  amountPaise: integer('amount_paise').notNull(),
  reason: text('reason').notNull(),
  status: text('status', { enum: ADVANCE_STATUS }).notNull().default('pending'),
  decidedBy: text('decided_by').references(() => staff.id),
  decidedAt: at('decided_at'),
  createdAt: at('created_at').notNull(),
}, (t) => [index('advances_staff_day').on(t.staffId, t.day)]);
