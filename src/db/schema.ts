import {
  boolean,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const departments = pgTable('departments', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  code: text('code').notNull().unique(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').unique(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash'),
  fullName: text('full_name').notNull(),
  role: text('role').notNull(), // 'student' | 'staff' | 'admin'
  memberId: text('member_id').notNull(),
  department: text('department').notNull(),
  phone: text('phone'),
  isActive: boolean('is_active').default(true).notNull(),
  isPrimaryAdmin: boolean('is_primary_admin').default(false).notNull(),
  failedLoginAttempts: integer('failed_login_attempts').default(0).notNull(),
  lockedUntil: timestamp('locked_until'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const adminInvitations = pgTable('admin_invitations', {
  id: serial('id').primaryKey(),
  email: text('email').notNull(),
  fullName: text('full_name').notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  invitedById: integer('invited_by_id')
    .references(() => users.id)
    .notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  acceptedAt: timestamp('accepted_at'),
  revokedAt: timestamp('revoked_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const passwordResets = pgTable('password_resets', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: timestamp('expires_at').notNull(),
  usedAt: timestamp('used_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const complaints = pgTable('complaints', {
  id: serial('id').primaryKey(),
  referenceId: text('reference_id').notNull().unique(),
  reporterId: integer('reporter_id')
    .references(() => users.id)
    .notNull(),
  reporterName: text('reporter_name').notNull(),
  reporterMemberId: text('reporter_member_id').notNull(),
  reporterRole: text('reporter_role').notNull(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  category: text('category').notNull(),
  department: text('department').notNull(),
  location: text('location').notNull(),
  priority: text('priority').notNull(), // 'Low' | 'Medium' | 'High' | 'Urgent'
  status: text('status').default('Submitted').notNull(), // 'Submitted' | 'Under Review' | 'Assigned' | 'In Progress' | 'Resolved' | 'Rejected'
  assignedStaffId: integer('assigned_staff_id').references(() => users.id),
  adminRemarks: text('admin_remarks'),
  staffProgressRemarks: text('staff_progress_remarks'),
  proposedResolution: text('proposed_resolution'),
  resolutionDetails: text('resolution_details'),
  rejectionReason: text('rejection_reason'),
  imageFilename: text('image_filename'),
  imageOriginalName: text('image_original_name'),
  aiCategory: text('ai_category'),
  aiPriority: text('ai_priority'),
  aiDepartment: text('ai_department'),
  aiSummary: text('ai_summary'),
  aiDuplicateRef: text('ai_duplicate_ref'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
  resolvedAt: timestamp('resolved_at'),
});

export const complaintHistory = pgTable('complaint_history', {
  id: serial('id').primaryKey(),
  complaintId: integer('complaint_id')
    .references(() => complaints.id)
    .notNull(),
  previousStatus: text('previous_status'),
  newStatus: text('new_status').notNull(),
  updatedById: integer('updated_by_id')
    .references(() => users.id)
    .notNull(),
  updatedByName: text('updated_by_name').notNull(),
  updatedByRole: text('updated_by_role').notNull(),
  remarks: text('remarks'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const feedback = pgTable(
  'feedback',
  {
    id: serial('id').primaryKey(),
    complaintId: integer('complaint_id')
      .references(() => complaints.id)
      .notNull(),
    reporterId: integer('reporter_id')
      .references(() => users.id)
      .notNull(),
    rating: integer('rating').notNull(),
    satisfactionLevel: text('satisfaction_level').notNull(),
    comments: text('comments').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('feedback_complaint_unique_idx').on(table.complaintId)],
);

export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  recipientId: integer('recipient_id')
    .references(() => users.id)
    .notNull(),
  complaintId: integer('complaint_id').references(() => complaints.id),
  complaintRef: text('complaint_ref'),
  title: text('title').notNull(),
  message: text('message').notNull(),
  type: text('type').notNull(),
  isRead: boolean('is_read').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const emailDeliveryLogs = pgTable('email_delivery_logs', {
  id: serial('id').primaryKey(),
  complaintId: integer('complaint_id').references(() => complaints.id),
  recipientEmail: text('recipient_email').notNull(),
  subject: text('subject').notNull(),
  status: text('status').notNull(), // 'sent' | 'skipped_no_key' | 'failed'
  dedupeKey: text('dedupe_key').notNull().unique(),
  attempts: integer('attempts').default(1).notNull(),
  providerMessageId: text('provider_message_id'),
  errorMessage: text('error_message'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  actorId: integer('actor_id').references(() => users.id),
  actorEmail: text('actor_email'),
  actorRole: text('actor_role'),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id'),
  details: text('details'),
  ipAddress: text('ip_address'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const appSettings = pgTable('app_settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const contactMessages = pgTable('contact_messages', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull(),
  department: text('department'),
  message: text('message').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
