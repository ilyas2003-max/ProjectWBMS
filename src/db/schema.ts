import {
  boolean, customType, date, doublePrecision, index, integer, pgEnum, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid,
} from 'drizzle-orm/pg-core';

export const roleEnum = pgEnum('role', ['ceo', 'coo', 'admin', 'finance', 'manager', 'sales', 'staff']);
export const slotEnum = pgEnum('report_slot', ['morning', 'afternoon', 'closing']);
export const attendanceEnum = pgEnum('attendance_status', ['full', 'half', 'absent']);

export const priorityEnum = pgEnum('task_priority', ['high', 'medium', 'low']);
export const taskStatusEnum = pgEnum('task_status', ['pending', 'in_progress', 'completed', 'blocked']);
export const expenseCategoryEnum = pgEnum('expense_category', ['client', 'factory', 'office', 'miscellaneous']);
export const expenseTypeEnum = pgEnum('expense_type', ['transport', 'food', 'purchase', 'fuel', 'accommodation', 'maintenance', 'other']);
export const advanceKindEnum = pgEnum('advance_kind', ['salary', 'visit']);
export const advanceStatusEnum = pgEnum('advance_status', ['pending', 'approved', 'rejected']);
export const fileKindEnum = pgEnum('file_kind', ['task', 'voice', 'note', 'report', 'expense']);

export const loginKindEnum = pgEnum('login_kind', ['login', 'logout', 'wrong_pin', 'locked']);

const bytea = customType<{ data: Uint8Array }>({ dataType: () => 'bytea' });
const at = (name: string) => timestamp(name, { withTimezone: true });

export const departments = pgTable('departments', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull().unique(),
  active: boolean('active').notNull().default(true),
}).enableRLS();

export const staff = pgTable('staff', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  phone: text('phone').notNull().unique(),
  pinHash: text('pin_hash').notNull(),
  role: roleEnum('role').notNull(),
  departmentId: uuid('department_id').references(() => departments.id),
  active: boolean('active').notNull().default(true),
  failedAttempts: integer('failed_attempts').notNull().default(0),
  lockedUntil: at('locked_until'),
  /** Moved forward every minute while the app is open on screen; set to now by a logout. */
  onlineUntil: at('online_until'),
  lastSeenAt: at('last_seen_at'),
  createdAt: at('created_at').notNull().defaultNow(),
}).enableRLS();

/** Only a hash of the cookie's token is kept, so a copy of the database cannot be used to sign in. */
export const sessions = pgTable('sessions', {
  tokenHash: text('token_hash').primaryKey(),
  staffId: uuid('staff_id').notNull().references(() => staff.id, { onDelete: 'cascade' }),
  expiresAt: at('expires_at').notNull(),
}, (t) => [index('sessions_staff').on(t.staffId)]).enableRLS();

/** Who logged in and out, and wrong PINs for real accounts. Tries while an account is locked are not kept, so guessing cannot fill the table. */
export const loginEvents = pgTable('login_events', {
  id: uuid('id').primaryKey().defaultRandom(),
  staffId: uuid('staff_id').notNull().references(() => staff.id, { onDelete: 'cascade' }),
  kind: loginKindEnum('kind').notNull(),
  device: text('device').notNull(),
  at: at('at').notNull(),
}, (t) => [index('login_events_at').on(t.at), index('login_events_staff').on(t.staffId, t.at)]).enableRLS();

export const dailyReports = pgTable('daily_reports', {
  id: uuid('id').primaryKey().defaultRandom(),
  staffId: uuid('staff_id').notNull().references(() => staff.id),
  day: date('day', { mode: 'string' }).notNull(),
  slot: slotEnum('slot').notNull(),
  text: text('text').notNull(),
  /** First submit. Edits never change it, so an edit cannot make a report late or on time. */
  submittedAt: at('submitted_at').notNull(),
  updatedAt: at('updated_at').notNull(),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  accuracyM: doublePrecision('accuracy_m'),
  place: text('place').notNull(),
  differentLocation: boolean('different_location').notNull().default(false),
  distanceM: integer('distance_m'),
  usualPlace: text('usual_place'),
  locationReason: text('location_reason'),
  clientIds: uuid('client_ids').array().notNull().default([]),
}, (t) => [
  uniqueIndex('daily_reports_one_per_slot').on(t.staffId, t.day, t.slot),
  index('daily_reports_day').on(t.day),
]).enableRLS();

export const attendance = pgTable('attendance', {
  staffId: uuid('staff_id').notNull().references(() => staff.id),
  day: date('day', { mode: 'string' }).notNull(),
  status: attendanceEnum('status').notNull(),
  reason: text('reason').notNull(),
  verifiedBy: uuid('verified_by').references(() => staff.id),
  verifiedAt: at('verified_at'),
}, (t) => [primaryKey({ columns: [t.staffId, t.day] }), index('attendance_day').on(t.day)]).enableRLS();

export const attendanceComments = pgTable('attendance_comments', {
  id: uuid('id').primaryKey().defaultRandom(),
  staffId: uuid('staff_id').notNull().references(() => staff.id),
  day: date('day', { mode: 'string' }).notNull(),
  authorId: uuid('author_id').notNull().references(() => staff.id),
  text: text('text').notNull(),
  createdAt: at('created_at').notNull(),
}, (t) => [index('attendance_comments_day').on(t.staffId, t.day)]).enableRLS();

/** One row. Times are minutes after midnight in the company's time zone. */
export const settings = pgTable('settings', {
  id: integer('id').primaryKey().default(1),
  goLive: date('go_live', { mode: 'string' }).notNull(),
  attendanceCutoff: integer('attendance_cutoff').notNull().default(600),
  morningDeadline: integer('morning_deadline').notNull().default(780),
  afternoonDeadline: integer('afternoon_deadline').notNull().default(1080),
  closingDeadline: integer('closing_deadline').notNull().default(1320),
  /** Extra minutes before an afternoon or closing report is late. The morning attendance time has none. */
  lateGrace: integer('late_grace').notNull().default(0),
}).enableRLS();

export const clients = pgTable('clients', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull().unique(),
  createdAt: at('created_at').notNull().defaultNow(),
}).enableRLS();

/** Uploaded first, then attached: kind and refId stay empty until the form it belongs to is saved. */
export const files = pgTable('files', {
  id: uuid('id').primaryKey().defaultRandom(),
  ownerId: uuid('owner_id').notNull().references(() => staff.id),
  name: text('name').notNull(),
  mime: text('mime').notNull(),
  data: bytea('data').notNull(),
  kind: fileKindEnum('kind'),
  refId: uuid('ref_id'),
  createdAt: at('created_at').notNull(),
}, (t) => [index('files_ref').on(t.kind, t.refId)]).enableRLS();

/** Exactly one target: a person, a department or everyone. A department's task has one shared status. */
export const tasks = pgTable('tasks', {
  id: uuid('id').primaryKey().defaultRandom(),
  title: text('title').notNull(),
  details: text('details').notNull().default(''),
  priority: priorityEnum('priority').notNull(),
  status: taskStatusEnum('status').notNull().default('pending'),
  day: date('day', { mode: 'string' }).notNull(),
  dueDay: date('due_day', { mode: 'string' }),
  remindAt: at('remind_at'),
  assigneeId: uuid('assignee_id').references(() => staff.id),
  departmentId: uuid('department_id').references(() => departments.id),
  everyone: boolean('everyone').notNull().default(false),
  clientIds: uuid('client_ids').array().notNull().default([]),
  createdBy: uuid('created_by').notNull().references(() => staff.id),
  createdAt: at('created_at').notNull(),
  completedDay: date('completed_day', { mode: 'string' }),
}, (t) => [index('tasks_assignee').on(t.assigneeId), index('tasks_day').on(t.day)]).enableRLS();

export const taskNotes = pgTable('task_notes', {
  id: uuid('id').primaryKey().defaultRandom(),
  taskId: uuid('task_id').notNull().references(() => tasks.id, { onDelete: 'cascade' }),
  authorId: uuid('author_id').notNull().references(() => staff.id),
  text: text('text').notNull(),
  /** null: everyone who can see the task. Otherwise only these people and the author. */
  visibleTo: uuid('visible_to').array(),
  createdAt: at('created_at').notNull(),
}, (t) => [index('task_notes_task').on(t.taskId)]).enableRLS();

export const expenses = pgTable('expenses', {
  id: uuid('id').primaryKey().defaultRandom(),
  staffId: uuid('staff_id').notNull().references(() => staff.id),
  day: date('day', { mode: 'string' }).notNull(),
  details: text('details').notNull(),
  amountPaise: integer('amount_paise').notNull(),
  category: expenseCategoryEnum('category').notNull(),
  type: expenseTypeEnum('type').notNull(),
  clientId: uuid('client_id').references(() => clients.id),
  createdAt: at('created_at').notNull(),
}, (t) => [index('expenses_staff_day').on(t.staffId, t.day)]).enableRLS();

export const advances = pgTable('advances', {
  id: uuid('id').primaryKey().defaultRandom(),
  staffId: uuid('staff_id').notNull().references(() => staff.id),
  day: date('day', { mode: 'string' }).notNull(),
  kind: advanceKindEnum('kind').notNull(),
  amountPaise: integer('amount_paise').notNull(),
  reason: text('reason').notNull(),
  status: advanceStatusEnum('status').notNull().default('pending'),
  decidedBy: uuid('decided_by').references(() => staff.id),
  decidedAt: at('decided_at'),
  createdAt: at('created_at').notNull(),
}, (t) => [index('advances_staff_day').on(t.staffId, t.day)]).enableRLS();
