import express, { type Request, type Response, type NextFunction } from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { z } from 'zod';
import { and, desc, eq, gte, ilike, isNull, lte, or, sql } from 'drizzle-orm';

import { db } from './src/db/index.ts';
import {
  adminInvitations,
  appSettings,
  auditLogs,
  complaintHistory,
  complaints,
  contactMessages,
  departments,
  emailDeliveryLogs,
  feedback,
  notifications,
  passwordResets,
  users,
} from './src/db/schema.ts';
import { adminAuth } from './src/lib/firebase-admin.ts';
import {
  COMPLAINT_CATEGORIES,
  COMPLAINT_PRIORITIES,
  COMPLAINT_STATUSES,
  DEFAULT_DEPARTMENTS,
  SATISFACTION_LEVELS,
} from './src/lib/constants.ts';
import {
  escapeCsvCell,
  generateOpaqueToken,
  getClientIp,
  hashPassword,
  hashToken,
  resolveSafeUploadPath,
  saveValidatedImage,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from './src/server/security.ts';
import {
  getAdminNotificationEmail,
  sendAdminNewComplaintEmail,
} from './src/server/email.ts';
import {
  analyzeComplaintWithGemini,
  generateAdminInsights,
  improveComplaintDescription,
} from './src/server/gemini.ts';
import {
  broadcastToAdmins,
  broadcastToUsers,
  registerSseClient,
} from './src/server/events.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env['PORT'] || 3000);
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MS = 15 * 60 * 1000;
const INITIAL_ADMIN_EMAILS = new Set([
  'sachin.gaddad2005@gmail.com',
  'sachingaddada6@gmail.com',
]);

let departmentsEnsured = false;

async function ensureDefaults(): Promise<void> {
  if (departmentsEnsured) return;
  try {
    for (const dept of DEFAULT_DEPARTMENTS) {
      await db
        .insert(departments)
        .values({ name: dept.name, code: dept.code })
        .onConflictDoNothing();
    }
    await db
      .insert(appSettings)
      .values({ key: 'staff_registration_enabled', value: 'true' })
      .onConflictDoNothing();
    departmentsEnsured = true;
  } catch (err) {
    console.error('Lazy default seeding warning:', err);
  }
}

async function getSetting(key: string, fallback: string): Promise<string> {
  const rows = await db
    .select({ value: appSettings.value })
    .from(appSettings)
    .where(eq(appSettings.key, key))
    .limit(1);
  return rows[0]?.value ?? fallback;
}

async function writeAuditLog(params: {
  actorId?: number | null;
  actorEmail?: string | null;
  actorRole?: string | null;
  action: string;
  entityType: string;
  entityId?: string | number | null;
  details?: string;
  ipAddress?: string;
}): Promise<void> {
  try {
    await db.insert(auditLogs).values({
      actorId: params.actorId ?? null,
      actorEmail: params.actorEmail ?? null,
      actorRole: params.actorRole ?? null,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId != null ? String(params.entityId) : null,
      details: params.details?.slice(0, 600) ?? null,
      ipAddress: params.ipAddress ?? null,
    });
  } catch (err) {
    console.error('Audit log insert failed:', err);
  }
}

async function createNotifications(
  recipientIds: number[],
  data: {
    complaintId?: number | null;
    complaintRef?: string | null;
    title: string;
    message: string;
    type: string;
  },
): Promise<void> {
  const uniqueIds = Array.from(new Set(recipientIds));
  if (uniqueIds.length === 0) return;
  try {
    const inserted = await db
      .insert(notifications)
      .values(
        uniqueIds.map((recipientId) => ({
          recipientId,
          complaintId: data.complaintId ?? null,
          complaintRef: data.complaintRef ?? null,
          title: data.title,
          message: data.message,
          type: data.type,
        })),
      )
      .returning();
    for (const row of inserted) {
      broadcastToUsers([row.recipientId], 'notification', row);
    }
  } catch (err) {
    console.error('Notification insert failed:', err);
  }
}

function sanitizeUser(u: typeof users.$inferSelect) {
  return {
    id: u.id,
    email: u.email,
    fullName: u.fullName,
    role: u.role as 'student' | 'staff' | 'admin',
    memberId: u.memberId,
    department: u.department,
    phone: u.phone,
    isActive: u.isActive,
    isPrimaryAdmin: u.isPrimaryAdmin,
    createdAt: u.createdAt.toISOString(),
  };
}

interface AuthedRequest extends Request {
  authUser?: typeof users.$inferSelect;
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  try {
    const session = verifySessionToken(token);
    if (session) {
      const [user] = await db
        .select()
        .from(users)
        .where(eq(users.id, session.userId))
        .limit(1);
      if (!user || !user.isActive) {
        res.status(401).json({ error: 'Account is inactive or unavailable.' });
        return;
      }
      req.authUser = user;
      next();
      return;
    }

    // Also support Firebase ID token directly if sent
    const decoded = await adminAuth.verifyIdToken(token);
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.uid, decoded.uid))
      .limit(1);
    if (!user || !user.isActive) {
      res.status(401).json({ error: 'Account is inactive or unavailable.' });
      return;
    }
    req.authUser = user;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired session.' });
  }
}

function requireRole(...roles: Array<'student' | 'staff' | 'admin'>) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser || !roles.includes(req.authUser.role as 'student' | 'staff' | 'admin')) {
      res.status(403).json({ error: 'You do not have permission to perform this action.' });
      return;
    }
    next();
  };
}

async function generateReferenceId(): Promise<string> {
  const year = new Date().getFullYear();
  const [countRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(complaints);
  const nextSeq = (countRow?.count ?? 0) + 1;
  const suffix = Math.random().toString(36).slice(2, 5).toUpperCase();
  return `CFX-${year}-${String(nextSeq).padStart(4, '0')}-${suffix}`;
}

async function getActiveAdminIds(): Promise<number[]> {
  const rows = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.role, 'admin'), eq(users.isActive, true)));
  return rows.map((r) => r.id);
}

async function buildComplaintList(rows: Array<typeof complaints.$inferSelect>) {
  if (rows.length === 0) return [];
  const staffIds = Array.from(
    new Set(rows.map((r) => r.assignedStaffId).filter((x): x is number => x != null)),
  );
  const staffMap = new Map<number, { fullName: string; email: string }>();
  if (staffIds.length > 0) {
    const staffRows = await db
      .select({ id: users.id, fullName: users.fullName, email: users.email })
      .from(users)
      .where(sql`${users.id} IN (${sql.join(staffIds.map((id) => sql`${id}`), sql`, `)})`);
    for (const s of staffRows) {
      staffMap.set(s.id, { fullName: s.fullName, email: s.email });
    }
  }
  const complaintIds = rows.map((r) => r.id);
  const fbRows = await db
    .select({ complaintId: feedback.complaintId })
    .from(feedback)
    .where(sql`${feedback.complaintId} IN (${sql.join(complaintIds.map((id) => sql`${id}`), sql`, `)})`);
  const fbSet = new Set(fbRows.map((f) => f.complaintId));

  return rows.map((r) => {
    const staff = r.assignedStaffId ? staffMap.get(r.assignedStaffId) : undefined;
    return {
      ...r,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
      resolvedAt: r.resolvedAt ? r.resolvedAt.toISOString() : null,
      assignedStaffName: staff?.fullName ?? null,
      assignedStaffEmail: staff?.email ?? null,
      hasFeedback: fbSet.has(r.id),
    };
  });
}

// Track IP-level login attempts safely in memory (complements DB per-account lockout)
const ipAttempts = new Map<string, { count: number; lockedUntil: number }>();

function checkIpLockout(ip: string): boolean {
  const rec = ipAttempts.get(ip);
  if (!rec) return false;
  if (rec.lockedUntil > Date.now()) return true;
  if (rec.lockedUntil <= Date.now() && rec.lockedUntil > 0) {
    ipAttempts.delete(ip);
  }
  return false;
}

function recordIpFailure(ip: string): void {
  const current = ipAttempts.get(ip) || { count: 0, lockedUntil: 0 };
  const nextCount = current.count + 1;
  ipAttempts.set(ip, {
    count: nextCount,
    lockedUntil: nextCount >= MAX_FAILED_ATTEMPTS * 3 ? Date.now() + LOCKOUT_MS : 0,
  });
}

// Zod schemas
const registerSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(150),
  memberId: z.string().trim().min(2).max(50),
  department: z.string().trim().min(2).max(100),
  phone: z.string().trim().max(30).optional().or(z.literal('')),
  password: z.string().min(8).max(128),
  role: z.enum(['student', 'staff']),
});

const loginSchema = z.object({
  email: z.string().trim().email().max(150),
  password: z.string().min(1).max(128),
  portal: z.enum(['member', 'admin']).optional(),
});

const setupAdminSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(150),
  password: z.string().min(8).max(128),
});

const complaintSchema = z.object({
  title: z.string().trim().min(4).max(160),
  description: z.string().trim().min(10).max(4000),
  category: z.enum(COMPLAINT_CATEGORIES),
  department: z.string().trim().min(2).max(100),
  location: z.string().trim().min(2).max(160),
  priority: z.enum(COMPLAINT_PRIORITIES),
  imageDataUrl: z.string().optional().nullable(),
  imageOriginalName: z.string().max(120).optional().nullable(),
  aiCategory: z.string().max(80).optional().nullable(),
  aiPriority: z.string().max(40).optional().nullable(),
  aiDepartment: z.string().max(100).optional().nullable(),
  aiSummary: z.string().max(600).optional().nullable(),
  aiDuplicateRef: z.string().max(80).optional().nullable(),
});

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '6mb' }));

// Security response headers (iframe-safe)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// ========================
// PUBLIC ROUTES
// ========================

app.get('/api/public/stats', async (_req, res) => {
  try {
    await ensureDefaults();
    const [complaintCounts] = await db
      .select({
        total: sql<number>`count(*)::int`,
        resolved: sql<number>`count(*) filter (where ${complaints.status} = 'Resolved')::int`,
      })
      .from(complaints);
    const [deptCount] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(departments);
    const [userCounts] = await db
      .select({
        members: sql<number>`count(*) filter (where ${users.role} in ('student','staff') and ${users.isActive} = true)::int`,
        admins: sql<number>`count(*) filter (where ${users.role} = 'admin' and ${users.isActive} = true)::int`,
      })
      .from(users);
    const staffReg = await getSetting('staff_registration_enabled', 'true');

    res.json({
      totalComplaints: complaintCounts?.total ?? 0,
      resolvedComplaints: complaintCounts?.resolved ?? 0,
      activeDepartments: deptCount?.count ?? DEFAULT_DEPARTMENTS.length,
      registeredMembers: userCounts?.members ?? 0,
      staffRegistrationEnabled: staffReg === 'true',
      hasAdminAccount: (userCounts?.admins ?? 0) > 0,
    });
  } catch (err) {
    console.error('Public stats failed:', err);
    res.status(500).json({ error: 'Unable to load campus statistics.' });
  }
});

app.get('/api/public/departments', async (_req, res) => {
  try {
    await ensureDefaults();
    const rows = await db.select().from(departments).orderBy(departments.name);
    res.json({ departments: rows });
  } catch (err) {
    console.error('Departments fetch failed:', err);
    res.status(500).json({ error: 'Unable to load departments.' });
  }
});

app.post('/api/public/contact', async (req, res) => {
  const schema = z.object({
    name: z.string().trim().min(2).max(100),
    email: z.string().trim().email().max(150),
    department: z.string().trim().max(100).optional().or(z.literal('')),
    message: z.string().trim().min(10).max(2000),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete all contact fields accurately.' });
    return;
  }
  try {
    await db.insert(contactMessages).values({
      name: parsed.data.name,
      email: parsed.data.email.toLowerCase(),
      department: parsed.data.department || null,
      message: parsed.data.message,
    });
    res.status(201).json({ message: 'Your inquiry has been received by CampusFix administration.' });
  } catch (err) {
    console.error('Contact save failed:', err);
    res.status(500).json({ error: 'Unable to submit inquiry right now.' });
  }
});

// ========================
// AUTH ROUTES
// ========================

app.post('/api/auth/register', async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please check your registration details. Password must be at least 8 characters.' });
    return;
  }

  try {
    await ensureDefaults();
    const { fullName, email, memberId, department, phone, password, role } = parsed.data;
    const normalizedEmail = email.toLowerCase();

    if (role === 'staff') {
      const enabled = await getSetting('staff_registration_enabled', 'true');
      if (enabled !== 'true') {
        res.status(403).json({ error: 'Staff self-registration is currently disabled by administration.' });
        return;
      }
    }

    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);
    if (existing.length > 0) {
      res.status(409).json({ error: 'An account with this email address already exists.' });
      return;
    }

    const [created] = await db
      .insert(users)
      .values({
        email: normalizedEmail,
        passwordHash: hashPassword(password),
        fullName,
        role,
        memberId,
        department,
        phone: phone || null,
        isActive: true,
        isPrimaryAdmin: false,
      })
      .returning();

    const ip = getClientIp(req.headers, req.socket.remoteAddress);
    await writeAuditLog({
      actorId: created.id,
      actorEmail: created.email,
      actorRole: created.role,
      action: 'user_registered',
      entityType: 'user',
      entityId: created.id,
      details: `${role} account created (${memberId})`,
      ipAddress: ip,
    });

    const token = signSessionToken({
      userId: created.id,
      email: created.email,
      role: created.role as 'student' | 'staff' | 'admin',
    });

    res.status(201).json({ token, user: sanitizeUser(created) });
  } catch (err) {
    console.error('Register failed:', err);
    res.status(500).json({ error: 'Registration failed. Please try again.' });
  }
});

app.post('/api/auth/setup-admin', async (req, res) => {
  const parsed = setupAdminSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a valid name, email, and password (8+ characters).' });
    return;
  }

  try {
    await ensureDefaults();
    const [existingAdmin] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.role, 'admin'))
      .limit(1);
    if (existingAdmin) {
      res.status(403).json({ error: 'An administrator account has already been configured.' });
      return;
    }

    const normalizedEmail = parsed.data.email.toLowerCase();
    const [existingEmail] = await db
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    let adminUser: typeof users.$inferSelect;
    if (existingEmail) {
      res.status(409).json({ error: 'Please use a dedicated administrator email address.' });
      return;
    } else {
      const [inserted] = await db
        .insert(users)
        .values({
          email: normalizedEmail,
          passwordHash: hashPassword(parsed.data.password),
          fullName: parsed.data.fullName,
          role: 'admin',
          memberId: 'ADM-001',
          department: 'General Administration',
          isActive: true,
          isPrimaryAdmin: true,
        })
        .returning();
      adminUser = inserted;
    }

    await writeAuditLog({
      actorId: adminUser.id,
      actorEmail: adminUser.email,
      actorRole: 'admin',
      action: 'primary_admin_initialized',
      entityType: 'user',
      entityId: adminUser.id,
      details: 'Primary administrator account initialized during first-run setup.',
      ipAddress: getClientIp(req.headers, req.socket.remoteAddress),
    });

    const token = signSessionToken({
      userId: adminUser.id,
      email: adminUser.email,
      role: 'admin',
    });
    res.status(201).json({ token, user: sanitizeUser(adminUser) });
  } catch (err) {
    console.error('Admin setup failed:', err);
    res.status(500).json({ error: 'Unable to initialize administrator account.' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid credentials.' });
    return;
  }

  const ip = getClientIp(req.headers, req.socket.remoteAddress);
  if (checkIpLockout(ip)) {
    res.status(429).json({
      error: 'Too many failed sign-in attempts. Please wait 15 minutes and try again.',
    });
    return;
  }

  const normalizedEmail = parsed.data.email.toLowerCase();
  const safeFailMessage = 'Invalid email or password.';

  try {
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    if (!user) {
      recordIpFailure(ip);
      await writeAuditLog({
        actorEmail: 'redacted',
        action: 'login_failed_unknown',
        entityType: 'auth',
        details: 'Failed login attempt against unrecognized account.',
        ipAddress: ip,
      });
      res.status(401).json({ error: safeFailMessage });
      return;
    }

    if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
      const remainingMin = Math.max(1, Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60000));
      res.status(423).json({
        error: `Account temporarily locked after repeated failed attempts. Try again in ${remainingMin} minute${remainingMin === 1 ? '' : 's'}.`,
      });
      return;
    }

    if (!user.isActive) {
      res.status(403).json({ error: 'This account is inactive. Contact administration.' });
      return;
    }

    if (parsed.data.portal === 'admin' && user.role !== 'admin') {
      recordIpFailure(ip);
      const attempts = user.failedLoginAttempts + 1;
      const shouldLock = attempts >= MAX_FAILED_ATTEMPTS;
      await db
        .update(users)
        .set({
          failedLoginAttempts: attempts,
          lockedUntil: shouldLock ? new Date(Date.now() + LOCKOUT_MS) : null,
          updatedAt: new Date(),
        })
        .where(eq(users.id, user.id));
      await writeAuditLog({
        actorId: user.id,
        actorEmail: user.email,
        actorRole: user.role,
        action: shouldLock ? 'account_locked' : 'admin_portal_denied',
        entityType: 'auth',
        entityId: user.id,
        details: `Non-admin attempted protected admin login (attempt ${attempts}).`,
        ipAddress: ip,
      });
      res.status(shouldLock ? 423 : 401).json({
        error: shouldLock
          ? 'Account temporarily locked for 15 minutes after 5 failed attempts.'
          : safeFailMessage,
      });
      return;
    }

    const passwordValid = verifyPassword(parsed.data.password, user.passwordHash);
    if (!passwordValid) {
      recordIpFailure(ip);
      const baseAttempts =
        user.lockedUntil && user.lockedUntil.getTime() <= Date.now()
          ? 0
          : user.failedLoginAttempts;
      const nextAttempts = baseAttempts + 1;
      const shouldLock = nextAttempts >= MAX_FAILED_ATTEMPTS;

      await db
        .update(users)
        .set({
          failedLoginAttempts: nextAttempts,
          lockedUntil: shouldLock ? new Date(Date.now() + LOCKOUT_MS) : null,
          updatedAt: new Date(),
        })
        .where(eq(users.id, user.id));

      await writeAuditLog({
        actorId: user.id,
        actorEmail: user.email,
        actorRole: user.role,
        action: shouldLock ? 'account_locked' : 'login_failed',
        entityType: 'auth',
        entityId: user.id,
        details: shouldLock
          ? 'Account locked for 15 minutes after 5 consecutive failed login attempts.'
          : `Failed login attempt ${nextAttempts} of ${MAX_FAILED_ATTEMPTS}.`,
        ipAddress: ip,
      });

      if (shouldLock) {
        res.status(423).json({
          error: 'Account temporarily locked for 15 minutes after 5 consecutive failed attempts.',
        });
        return;
      }

      const remaining = MAX_FAILED_ATTEMPTS - nextAttempts;
      res.status(401).json({
        error: `${safeFailMessage} ${remaining} attempt${remaining === 1 ? '' : 's'} remaining before temporary lockout.`,
      });
      return;
    }

    // Reset failed attempts on success
    await db
      .update(users)
      .set({ failedLoginAttempts: 0, lockedUntil: null, updatedAt: new Date() })
      .where(eq(users.id, user.id));

    await writeAuditLog({
      actorId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      action: 'login_success',
      entityType: 'auth',
      entityId: user.id,
      details: `Signed in via ${parsed.data.portal === 'admin' ? 'admin' : 'member'} login.`,
      ipAddress: ip,
    });

    const token = signSessionToken({
      userId: user.id,
      email: user.email,
      role: user.role as 'student' | 'staff' | 'admin',
    });

    res.json({ token, user: sanitizeUser(user) });
  } catch (err) {
    console.error('Login failed:', err);
    res.status(500).json({ error: 'Sign-in service unavailable. Please try again.' });
  }
});

app.post('/api/auth/google', async (req, res) => {
  const schema = z.object({
    idToken: z.string().min(10),
    portal: z.enum(['member', 'admin']).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Missing Google authentication token.' });
    return;
  }

  try {
    await ensureDefaults();
    const decoded = await adminAuth.verifyIdToken(parsed.data.idToken);
    const email = (decoded.email || '').toLowerCase();
    if (!email) {
      res.status(400).json({ error: 'Google account did not return a verified email address.' });
      return;
    }

    const ip = getClientIp(req.headers, req.socket.remoteAddress);
    let [existing] = await db
      .select()
      .from(users)
      .where(or(eq(users.uid, decoded.uid), eq(users.email, email)))
      .limit(1);

    if (!existing) {
      const [adminCountRow] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(users)
        .where(eq(users.role, 'admin'));
      const canBootstrapAdmin =
        Boolean(decoded.email_verified) &&
        ((adminCountRow?.count ?? 0) === 0 || INITIAL_ADMIN_EMAILS.has(email));
      const assignedRole =
        parsed.data.portal === 'admin' && canBootstrapAdmin
          ? 'admin'
          : Boolean(decoded.email_verified) && INITIAL_ADMIN_EMAILS.has(email)
            ? 'admin'
            : 'student';

      const [inserted] = await db
        .insert(users)
        .values({
          uid: decoded.uid,
          email,
          fullName: decoded.name || email.split('@')[0],
          role: assignedRole,
          memberId:
            assignedRole === 'admin'
              ? 'ADM-001'
              : `STU-${Math.floor(1000 + Math.random() * 9000)}`,
          department:
            assignedRole === 'admin' ? 'General Administration' : 'Computer Science',
          isActive: true,
          isPrimaryAdmin: assignedRole === 'admin' && (adminCountRow?.count ?? 0) === 0,
        })
        .returning();
      existing = inserted;
    } else if (!existing.uid) {
      const [updated] = await db
        .update(users)
        .set({ uid: decoded.uid, updatedAt: new Date() })
        .where(eq(users.id, existing.id))
        .returning();
      existing = updated;
    }

    if (!existing.isActive) {
      res.status(403).json({ error: 'This account is inactive. Contact administration.' });
      return;
    }

    if (parsed.data.portal === 'admin' && existing.role !== 'admin') {
      res.status(403).json({ error: 'This Google account does not have administrator access.' });
      return;
    }

    await db
      .update(users)
      .set({ failedLoginAttempts: 0, lockedUntil: null, updatedAt: new Date() })
      .where(eq(users.id, existing.id));

    await writeAuditLog({
      actorId: existing.id,
      actorEmail: existing.email,
      actorRole: existing.role,
      action: 'login_google_success',
      entityType: 'auth',
      entityId: existing.id,
      details: 'Signed in via verified Google account.',
      ipAddress: ip,
    });

    const token = signSessionToken({
      userId: existing.id,
      email: existing.email,
      role: existing.role as 'student' | 'staff' | 'admin',
    });

    res.json({ token, user: sanitizeUser(existing) });
  } catch (err) {
    console.error('Google sign-in failed:', err);
    res.status(401).json({ error: 'Google sign-in could not be verified.' });
  }
});

app.post('/api/auth/forgot-password', async (req, res) => {
  const schema = z.object({ email: z.string().trim().email().max(150) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter a valid email address.' });
    return;
  }

  try {
    const email = parsed.data.email.toLowerCase();
    const [user] = await db
      .select({ id: users.id, email: users.email })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    if (user) {
      const rawToken = generateOpaqueToken(24);
      await db.insert(passwordResets).values({
        userId: user.id,
        tokenHash: hashToken(rawToken),
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      });
      await writeAuditLog({
        actorId: user.id,
        actorEmail: user.email,
        action: 'password_reset_requested',
        entityType: 'auth',
        entityId: user.id,
        details: 'Password reset token issued (1h expiry).',
        ipAddress: getClientIp(req.headers, req.socket.remoteAddress),
      });
    }

    // Always return identical non-enumerating message
    res.json({
      message: 'If an account matches that email, password recovery instructions have been recorded.',
    });
  } catch (err) {
    console.error('Forgot password error:', err);
    res.status(500).json({ error: 'Unable to process request right now.' });
  }
});

app.post('/api/auth/accept-invite', async (req, res) => {
  const schema = z.object({
    token: z.string().min(10),
    password: z.string().min(8).max(128),
    memberId: z.string().trim().max(50).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid invitation token and password (8+ characters) are required.' });
    return;
  }

  try {
    const tokenHash = hashToken(parsed.data.token.trim());
    const [invite] = await db
      .select()
      .from(adminInvitations)
      .where(
        and(
          eq(adminInvitations.tokenHash, tokenHash),
          isNull(adminInvitations.acceptedAt),
          isNull(adminInvitations.revokedAt),
        ),
      )
      .limit(1);

    if (!invite || invite.expiresAt.getTime() < Date.now()) {
      res.status(400).json({ error: 'This invitation link is invalid or has expired.' });
      return;
    }

    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, invite.email))
      .limit(1);
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const [created] = await db
      .insert(users)
      .values({
        email: invite.email,
        fullName: invite.fullName,
        passwordHash: hashPassword(parsed.data.password),
        role: 'admin',
        memberId: parsed.data.memberId?.trim() || `ADM-${Math.floor(100 + Math.random() * 900)}`,
        department: 'General Administration',
        isActive: true,
        isPrimaryAdmin: false,
      })
      .returning();

    await db
      .update(adminInvitations)
      .set({ acceptedAt: new Date() })
      .where(eq(adminInvitations.id, invite.id));

    await writeAuditLog({
      actorId: created.id,
      actorEmail: created.email,
      actorRole: 'admin',
      action: 'admin_invitation_accepted',
      entityType: 'admin_invitation',
      entityId: invite.id,
      details: `New administrator ${created.email} accepted invitation and activated account.`,
      ipAddress: getClientIp(req.headers, req.socket.remoteAddress),
    });

    const sessionToken = signSessionToken({
      userId: created.id,
      email: created.email,
      role: 'admin',
    });
    res.status(201).json({ token: sessionToken, user: sanitizeUser(created) });
  } catch (err) {
    console.error('Accept invite failed:', err);
    res.status(500).json({ error: 'Unable to complete invitation acceptance.' });
  }
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
  res.json({ user: sanitizeUser(req.authUser!) });
});

app.patch('/api/auth/profile', requireAuth, async (req: AuthedRequest, res) => {
  const schema = z.object({
    fullName: z.string().trim().min(2).max(100),
    department: z.string().trim().min(2).max(100),
    phone: z.string().trim().max(30).optional().or(z.literal('')),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide valid profile details.' });
    return;
  }

  try {
    const [updated] = await db
      .update(users)
      .set({
        fullName: parsed.data.fullName,
        department: parsed.data.department,
        phone: parsed.data.phone || null,
        updatedAt: new Date(),
      })
      .where(eq(users.id, req.authUser!.id))
      .returning();
    res.json({ user: sanitizeUser(updated) });
  } catch (err) {
    console.error('Profile update failed:', err);
    res.status(500).json({ error: 'Unable to update profile.' });
  }
});

// ========================
// REAL-TIME SSE
// ========================

app.get('/api/events', requireAuth, (req: AuthedRequest, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);
  const unregister = registerSseClient(
    req.authUser!.id,
    req.authUser!.role as 'student' | 'staff' | 'admin',
    res,
  );
  const keepAlive = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(keepAlive);
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(keepAlive);
    unregister();
  });
});

// ========================
// SECURE FILE SERVING
// ========================

app.get('/api/uploads/:filename', requireAuth, async (req: AuthedRequest, res) => {
  const filename = String(req.params.filename || '');
  const safePath = resolveSafeUploadPath(filename);
  if (!safePath) {
    res.status(400).json({ error: 'Invalid file reference.' });
    return;
  }

  try {
    const [complaint] = await db
      .select({
        reporterId: complaints.reporterId,
        assignedStaffId: complaints.assignedStaffId,
      })
      .from(complaints)
      .where(eq(complaints.imageFilename, filename))
      .limit(1);

    if (!complaint) {
      res.status(404).json({ error: 'File not found.' });
      return;
    }

    const user = req.authUser!;
    const allowed =
      user.role === 'admin' ||
      complaint.reporterId === user.id ||
      (user.role === 'staff' && complaint.assignedStaffId === user.id);

    if (!allowed) {
      res.status(403).json({ error: 'You are not authorized to view this evidence.' });
      return;
    }

    if (!fs.existsSync(safePath)) {
      res.status(404).json({ error: 'File is no longer available.' });
      return;
    }
    res.sendFile(safePath);
  } catch (err) {
    console.error('Upload serve failed:', err);
    res.status(500).json({ error: 'Unable to load attachment.' });
  }
});

// ========================
// COMPLAINTS ROUTES
// ========================

app.get('/api/complaints', requireAuth, async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const scope = String(req.query.scope || 'all'); // 'own' | 'assigned' | 'all' | 'student' | 'staff'
  const search = String(req.query.search || '').trim();
  const status = String(req.query.status || '').trim();
  const category = String(req.query.category || '').trim();
  const priority = String(req.query.priority || '').trim();
  const department = String(req.query.department || '').trim();

  try {
    const conditions = [];

    if (user.role === 'student') {
      conditions.push(eq(complaints.reporterId, user.id));
    } else if (user.role === 'staff') {
      if (scope === 'assigned') {
        conditions.push(eq(complaints.assignedStaffId, user.id));
      } else if (scope === 'own') {
        conditions.push(eq(complaints.reporterId, user.id));
      } else {
        conditions.push(
          or(eq(complaints.reporterId, user.id), eq(complaints.assignedStaffId, user.id)),
        );
      }
    } else {
      // Admin
      if (scope === 'student') {
        conditions.push(eq(complaints.reporterRole, 'student'));
      } else if (scope === 'staff') {
        conditions.push(eq(complaints.reporterRole, 'staff'));
      }
    }

    if (search) {
      conditions.push(
        or(
          ilike(complaints.referenceId, `%${search}%`),
          ilike(complaints.title, `%${search}%`),
          ilike(complaints.location, `%${search}%`),
        ),
      );
    }
    if (status && COMPLAINT_STATUSES.includes(status as (typeof COMPLAINT_STATUSES)[number])) {
      conditions.push(eq(complaints.status, status));
    }
    if (category && COMPLAINT_CATEGORIES.includes(category as (typeof COMPLAINT_CATEGORIES)[number])) {
      conditions.push(eq(complaints.category, category));
    }
    if (priority && COMPLAINT_PRIORITIES.includes(priority as (typeof COMPLAINT_PRIORITIES)[number])) {
      conditions.push(eq(complaints.priority, priority));
    }
    if (department) {
      conditions.push(eq(complaints.department, department));
    }

    const rows =
      conditions.length > 0
        ? await db
            .select()
            .from(complaints)
            .where(and(...conditions))
            .orderBy(desc(complaints.createdAt))
        : await db.select().from(complaints).orderBy(desc(complaints.createdAt));

    const enriched = await buildComplaintList(rows);
    res.json({ complaints: enriched });
  } catch (err) {
    console.error('Fetch complaints failed:', err);
    res.status(500).json({ error: 'Unable to load complaints.' });
  }
});

app.get('/api/complaints/:id', requireAuth, async (req: AuthedRequest, res) => {
  const idParam = String(req.params.id || '').trim();
  const isNumeric = /^\d+$/.test(idParam);

  try {
    const [row] = await db
      .select()
      .from(complaints)
      .where(
        isNumeric
          ? eq(complaints.id, Number(idParam))
          : eq(complaints.referenceId, idParam.toUpperCase()),
      )
      .limit(1);

    if (!row) {
      res.status(404).json({ error: 'Complaint not found.' });
      return;
    }

    const user = req.authUser!;
    const allowed =
      user.role === 'admin' ||
      row.reporterId === user.id ||
      (user.role === 'staff' && row.assignedStaffId === user.id);

    if (!allowed) {
      res.status(403).json({ error: 'You are not authorized to view this complaint.' });
      return;
    }

    const [enriched] = await buildComplaintList([row]);
    const history = await db
      .select()
      .from(complaintHistory)
      .where(eq(complaintHistory.complaintId, row.id))
      .orderBy(desc(complaintHistory.createdAt));
    const [fb] = await db
      .select()
      .from(feedback)
      .where(eq(feedback.complaintId, row.id))
      .limit(1);

    res.json({
      complaint: enriched,
      history: history.map((h) => ({ ...h, createdAt: h.createdAt.toISOString() })),
      feedback: fb ? { ...fb, createdAt: fb.createdAt.toISOString() } : null,
    });
  } catch (err) {
    console.error('Fetch complaint detail failed:', err);
    res.status(500).json({ error: 'Unable to load complaint details.' });
  }
});

app.post('/api/complaints', requireAuth, async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  if (user.role !== 'student' && user.role !== 'staff') {
    res.status(403).json({ error: 'Only Students and Staff submit campus complaints.' });
    return;
  }

  const parsed = complaintSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete all required complaint fields accurately.' });
    return;
  }

  try {
    let imageFilename: string | null = null;
    let imageOriginalName: string | null = null;
    if (parsed.data.imageDataUrl) {
      try {
        const saved = saveValidatedImage(
          parsed.data.imageDataUrl,
          parsed.data.imageOriginalName || 'evidence.jpg',
        );
        imageFilename = saved.filename;
        imageOriginalName = saved.originalName;
      } catch (imgErr) {
        res.status(400).json({
          error: imgErr instanceof Error ? imgErr.message : 'Invalid image upload.',
        });
        return;
      }
    }

    const referenceId = await generateReferenceId();
    const [created] = await db
      .insert(complaints)
      .values({
        referenceId,
        reporterId: user.id,
        reporterName: user.fullName,
        reporterMemberId: user.memberId,
        reporterRole: user.role,
        title: parsed.data.title,
        description: parsed.data.description,
        category: parsed.data.category,
        department: parsed.data.department,
        location: parsed.data.location,
        priority: parsed.data.priority,
        status: 'Submitted',
        imageFilename,
        imageOriginalName,
        aiCategory: parsed.data.aiCategory || null,
        aiPriority: parsed.data.aiPriority || null,
        aiDepartment: parsed.data.aiDepartment || null,
        aiSummary: parsed.data.aiSummary || null,
        aiDuplicateRef: parsed.data.aiDuplicateRef || null,
      })
      .returning();

    await db.insert(complaintHistory).values({
      complaintId: created.id,
      previousStatus: null,
      newStatus: 'Submitted',
      updatedById: user.id,
      updatedByName: user.fullName,
      updatedByRole: user.role,
      remarks: 'Complaint submitted for administrative review.',
    });

    await writeAuditLog({
      actorId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      action: 'complaint_submitted',
      entityType: 'complaint',
      entityId: created.referenceId,
      details: `${created.category} (${created.priority}) submitted for ${created.location}.`,
      ipAddress: getClientIp(req.headers, req.socket.remoteAddress),
    });

    // Strict Notification Rule:
    // New Student or Staff complaint -> Notify ADMIN ONLY (never notify reporter!).
    const adminIds = await getActiveAdminIds();
    await createNotifications(adminIds, {
      complaintId: created.id,
      complaintRef: created.referenceId,
      title: `New ${user.role === 'staff' ? 'Staff' : 'Student'} Complaint`,
      message: `${created.referenceId}: ${created.title} (${created.priority})`,
      type: 'new_complaint',
    });

    // Send email alert to sachingaddada6@gmail.com (or ADMIN_NOTIFICATION_EMAIL) asynchronously after insertion
    const emailResult = await sendAdminNewComplaintEmail({
      complaintId: created.id,
      referenceId: created.referenceId,
      reporterName: user.fullName,
      reporterRole: user.role,
      title: created.title,
      description: created.description,
      category: created.category,
      department: created.department,
      location: created.location,
      priority: created.priority,
      createdAt: created.createdAt,
    }).catch((err) => {
      console.error('Admin email dispatch error:', err);
      return { status: 'failed' };
    });

    const [enriched] = await buildComplaintList([created]);
    broadcastToAdmins('complaint_updated', { complaint: enriched });

    res.status(201).json({
      complaint: enriched,
      emailStatus: emailResult.status,
    });
  } catch (err) {
    console.error('Create complaint failed:', err);
    res.status(500).json({ error: 'Unable to submit complaint. Please try again.' });
  }
});

app.patch(
  '/api/complaints/:id/admin',
  requireAuth,
  requireRole('admin'),
  async (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'Invalid complaint ID.' });
      return;
    }

    const schema = z.object({
      status: z.enum(COMPLAINT_STATUSES),
      assignedStaffId: z.number().int().positive().nullable().optional(),
      adminRemarks: z.string().trim().max(2000).optional().nullable(),
      resolutionDetails: z.string().trim().max(2000).optional().nullable(),
      rejectionReason: z.string().trim().max(2000).optional().nullable(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid complaint update payload.' });
      return;
    }

    try {
      const [existing] = await db
        .select()
        .from(complaints)
        .where(eq(complaints.id, id))
        .limit(1);
      if (!existing) {
        res.status(404).json({ error: 'Complaint not found.' });
        return;
      }

      if (parsed.data.status === 'Rejected' && !parsed.data.rejectionReason?.trim()) {
        res.status(400).json({ error: 'A rejection reason is required when rejecting a complaint.' });
        return;
      }
      if (parsed.data.status === 'Resolved' && !parsed.data.resolutionDetails?.trim() && !existing.proposedResolution) {
        res.status(400).json({ error: 'Resolution details are required to confirm resolution.' });
        return;
      }

      let nextAssignedStaffId =
        parsed.data.assignedStaffId !== undefined
          ? parsed.data.assignedStaffId
          : existing.assignedStaffId;

      if (nextAssignedStaffId != null) {
        const [staffMember] = await db
          .select({ id: users.id, role: users.role, isActive: users.isActive })
          .from(users)
          .where(eq(users.id, nextAssignedStaffId))
          .limit(1);
        if (!staffMember || staffMember.role !== 'staff' || !staffMember.isActive) {
          res.status(400).json({ error: 'Selected assignee must be an active staff account.' });
          return;
        }
      }

      const finalStatus =
        parsed.data.status === 'Submitted' && nextAssignedStaffId && nextAssignedStaffId !== existing.assignedStaffId
          ? 'Assigned'
          : parsed.data.status;

      const resolvedText =
        finalStatus === 'Resolved'
          ? parsed.data.resolutionDetails?.trim() || existing.proposedResolution || existing.resolutionDetails
          : existing.resolutionDetails;

      const [updated] = await db
        .update(complaints)
        .set({
          status: finalStatus,
          assignedStaffId: nextAssignedStaffId,
          adminRemarks:
            parsed.data.adminRemarks !== undefined
              ? parsed.data.adminRemarks
              : existing.adminRemarks,
          resolutionDetails: resolvedText,
          rejectionReason:
            finalStatus === 'Rejected'
              ? parsed.data.rejectionReason?.trim() || existing.rejectionReason
              : existing.rejectionReason,
          resolvedAt: finalStatus === 'Resolved' ? new Date() : existing.resolvedAt,
          updatedAt: new Date(),
        })
        .where(eq(complaints.id, id))
        .returning();

      const admin = req.authUser!;
      const remarkParts = [];
      if (parsed.data.adminRemarks?.trim()) remarkParts.push(parsed.data.adminRemarks.trim());
      if (finalStatus === 'Rejected' && parsed.data.rejectionReason?.trim()) {
        remarkParts.push(`Rejection reason: ${parsed.data.rejectionReason.trim()}`);
      }
      if (finalStatus === 'Resolved' && resolvedText) {
        remarkParts.push(`Resolution confirmed: ${resolvedText}`);
      }

      await db.insert(complaintHistory).values({
        complaintId: id,
        previousStatus: existing.status,
        newStatus: finalStatus,
        updatedById: admin.id,
        updatedByName: admin.fullName,
        updatedByRole: admin.role,
        remarks: remarkParts.join(' — ') || `Status updated to ${finalStatus}.`,
      });

      await writeAuditLog({
        actorId: admin.id,
        actorEmail: admin.email,
        actorRole: admin.role,
        action: 'complaint_admin_updated',
        entityType: 'complaint',
        entityId: updated.referenceId,
        details: `${existing.status} -> ${finalStatus}${nextAssignedStaffId ? ` (assigned staff #${nextAssignedStaffId})` : ''}`,
        ipAddress: getClientIp(req.headers, req.socket.remoteAddress),
      });

      // Notify assigned staff if newly assigned
      if (nextAssignedStaffId && nextAssignedStaffId !== existing.assignedStaffId) {
        await createNotifications([nextAssignedStaffId], {
          complaintId: updated.id,
          complaintRef: updated.referenceId,
          title: 'New Assigned Work',
          message: `You were assigned ${updated.referenceId}: ${updated.title}`,
          type: 'assignment',
        });
      }

      // Notify original reporter of status change or resolution confirmation
      await createNotifications([updated.reporterId], {
        complaintId: updated.id,
        complaintRef: updated.referenceId,
        title:
          finalStatus === 'Resolved'
            ? 'Complaint Resolved — Share Feedback'
            : `Complaint Status: ${finalStatus}`,
        message:
          finalStatus === 'Resolved'
            ? `${updated.referenceId} has been confirmed resolved. You can now submit feedback.`
            : `${updated.referenceId} moved from ${existing.status} to ${finalStatus}.`,
        type: finalStatus === 'Resolved' ? 'resolved' : 'status_update',
      });

      const [enriched] = await buildComplaintList([updated]);
      const targets = [updated.reporterId, ...(nextAssignedStaffId ? [nextAssignedStaffId] : [])];
      broadcastToUsers(targets, 'complaint_updated', { complaint: enriched });
      broadcastToAdmins('complaint_updated', { complaint: enriched });

      res.json({ complaint: enriched });
    } catch (err) {
      console.error('Admin update complaint failed:', err);
      res.status(500).json({ error: 'Unable to update complaint.' });
    }
  },
);

app.patch(
  '/api/complaints/:id/staff',
  requireAuth,
  requireRole('staff'),
  async (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'Invalid complaint ID.' });
      return;
    }

    const schema = z.object({
      status: z.enum(['Assigned', 'In Progress']),
      progressRemarks: z.string().trim().min(3).max(2000),
      proposedResolution: z.string().trim().max(2000).optional().nullable(),
      notifyReporter: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter valid progress remarks.' });
      return;
    }

    try {
      const [existing] = await db
        .select()
        .from(complaints)
        .where(eq(complaints.id, id))
        .limit(1);
      if (!existing) {
        res.status(404).json({ error: 'Complaint not found.' });
        return;
      }

      if (existing.assignedStaffId !== req.authUser!.id) {
        res.status(403).json({ error: 'Only the assigned staff member can update work progress.' });
        return;
      }

      if (existing.status === 'Resolved' || existing.status === 'Rejected') {
        res.status(400).json({ error: 'Closed complaints cannot be modified by staff.' });
        return;
      }

      const [updated] = await db
        .update(complaints)
        .set({
          status: parsed.data.status,
          staffProgressRemarks: parsed.data.progressRemarks,
          proposedResolution:
            parsed.data.proposedResolution?.trim() || existing.proposedResolution,
          updatedAt: new Date(),
        })
        .where(eq(complaints.id, id))
        .returning();

      const staff = req.authUser!;
      const submittedForReview = Boolean(parsed.data.proposedResolution?.trim());
      await db.insert(complaintHistory).values({
        complaintId: id,
        previousStatus: existing.status,
        newStatus: parsed.data.status,
        updatedById: staff.id,
        updatedByName: staff.fullName,
        updatedByRole: staff.role,
        remarks: submittedForReview
          ? `Progress update & resolution submitted for Admin review: ${parsed.data.proposedResolution!.trim()}`
          : parsed.data.progressRemarks,
      });

      const adminIds = await getActiveAdminIds();
      await createNotifications(adminIds, {
        complaintId: updated.id,
        complaintRef: updated.referenceId,
        title: submittedForReview
          ? 'Resolution Submitted for Admin Review'
          : 'Staff Progress Update',
        message: `${staff.fullName} updated ${updated.referenceId}: ${parsed.data.progressRemarks.slice(0, 110)}`,
        type: submittedForReview ? 'resolution_review' : 'staff_progress',
      });

      if (parsed.data.notifyReporter) {
        await createNotifications([updated.reporterId], {
          complaintId: updated.id,
          complaintRef: updated.referenceId,
          title: 'Progress Update on Your Complaint',
          message: `${updated.referenceId} is now ${parsed.data.status}: ${parsed.data.progressRemarks.slice(0, 110)}`,
          type: 'status_update',
        });
      }

      await writeAuditLog({
        actorId: staff.id,
        actorEmail: staff.email,
        actorRole: staff.role,
        action: submittedForReview ? 'staff_resolution_proposed' : 'staff_progress_updated',
        entityType: 'complaint',
        entityId: updated.referenceId,
        details: parsed.data.progressRemarks.slice(0, 200),
        ipAddress: getClientIp(req.headers, req.socket.remoteAddress),
      });

      const [enriched] = await buildComplaintList([updated]);
      broadcastToUsers([updated.reporterId, staff.id], 'complaint_updated', { complaint: enriched });
      broadcastToAdmins('complaint_updated', { complaint: enriched });

      res.json({ complaint: enriched });
    } catch (err) {
      console.error('Staff update failed:', err);
      res.status(500).json({ error: 'Unable to save progress update.' });
    }
  },
);

// ========================
// FEEDBACK ROUTES
// ========================

app.post('/api/complaints/:id/feedback', requireAuth, async (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const schema = z.object({
    rating: z.number().int().min(1).max(5),
    satisfactionLevel: z.enum(SATISFACTION_LEVELS),
    comments: z.string().trim().min(5).max(1500),
  });
  const parsed = schema.safeParse(req.body);
  if (!Number.isInteger(id) || !parsed.success) {
    res.status(400).json({ error: 'Provide a rating (1–5), satisfaction level, and comments.' });
    return;
  }

  try {
    const [complaint] = await db
      .select()
      .from(complaints)
      .where(eq(complaints.id, id))
      .limit(1);
    if (!complaint) {
      res.status(404).json({ error: 'Complaint not found.' });
      return;
    }
    if (complaint.reporterId !== req.authUser!.id) {
      res.status(403).json({ error: 'Only the original reporter can submit feedback.' });
      return;
    }
    if (complaint.status !== 'Resolved') {
      res.status(400).json({ error: 'Feedback is only available after Admin confirms resolution.' });
      return;
    }

    const [existing] = await db
      .select({ id: feedback.id })
      .from(feedback)
      .where(eq(feedback.complaintId, id))
      .limit(1);
    if (existing) {
      res.status(409).json({ error: 'Feedback has already been submitted for this complaint.' });
      return;
    }

    const [created] = await db
      .insert(feedback)
      .values({
        complaintId: id,
        reporterId: req.authUser!.id,
        rating: parsed.data.rating,
        satisfactionLevel: parsed.data.satisfactionLevel,
        comments: parsed.data.comments,
      })
      .returning();

    const adminIds = await getActiveAdminIds();
    await createNotifications(adminIds, {
      complaintId: id,
      complaintRef: complaint.referenceId,
      title: 'New Resolution Feedback',
      message: `${complaint.referenceId} received ${parsed.data.rating}/5 (${parsed.data.satisfactionLevel}).`,
      type: 'feedback',
    });

    await writeAuditLog({
      actorId: req.authUser!.id,
      actorEmail: req.authUser!.email,
      actorRole: req.authUser!.role,
      action: 'feedback_submitted',
      entityType: 'feedback',
      entityId: complaint.referenceId,
      details: `Rating ${parsed.data.rating}/5 (${parsed.data.satisfactionLevel})`,
      ipAddress: getClientIp(req.headers, req.socket.remoteAddress),
    });

    res.status(201).json({ feedback: { ...created, createdAt: created.createdAt.toISOString() } });
  } catch (err) {
    console.error('Feedback submit failed:', err);
    res.status(500).json({ error: 'Unable to submit feedback.' });
  }
});

// ========================
// NOTIFICATIONS ROUTES
// ========================

app.get('/api/notifications', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.recipientId, req.authUser!.id))
      .orderBy(desc(notifications.createdAt))
      .limit(60);
    res.json({
      notifications: rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
      unreadCount: rows.filter((r) => !r.isRead).length,
    });
  } catch (err) {
    console.error('Notifications fetch failed:', err);
    res.status(500).json({ error: 'Unable to load notifications.' });
  }
});

app.patch('/api/notifications/:id/read', requireAuth, async (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) {
    res.status(400).json({ error: 'Invalid notification ID.' });
    return;
  }
  try {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(and(eq(notifications.id, id), eq(notifications.recipientId, req.authUser!.id)));
    res.json({ ok: true });
  } catch (err) {
    console.error('Mark read failed:', err);
    res.status(500).json({ error: 'Unable to update notification.' });
  }
});

app.post('/api/notifications/read-all', requireAuth, async (req: AuthedRequest, res) => {
  try {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.recipientId, req.authUser!.id));
    res.json({ ok: true });
  } catch (err) {
    console.error('Mark all read failed:', err);
    res.status(500).json({ error: 'Unable to mark notifications read.' });
  }
});

// ========================
// GEMINI AI ROUTES
// ========================

app.post('/api/ai/analyze-complaint', requireAuth, async (req: AuthedRequest, res) => {
  const schema = z.object({
    title: z.string().trim().min(3).max(200),
    description: z.string().trim().min(8).max(4000),
    location: z.string().trim().max(160).optional().default(''),
    department: z.string().trim().max(100).optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter a complaint title and description before running AI analysis.' });
    return;
  }

  try {
    const recent = await db
      .select({
        referenceId: complaints.referenceId,
        title: complaints.title,
        category: complaints.category,
        location: complaints.location,
        status: complaints.status,
      })
      .from(complaints)
      .orderBy(desc(complaints.createdAt))
      .limit(20);

    const analysis = await analyzeComplaintWithGemini({
      title: parsed.data.title,
      description: parsed.data.description,
      location: parsed.data.location,
      department: parsed.data.department,
      existingComplaints: recent,
    });
    res.json({ analysis });
  } catch (err) {
    console.error('Gemini analyze failed:', err);
    res.status(503).json({
      error: 'AI recommendations are temporarily unavailable. You can still submit your complaint normally.',
    });
  }
});

app.post('/api/ai/improve-description', requireAuth, async (req: AuthedRequest, res) => {
  const schema = z.object({
    title: z.string().trim().max(200).optional().default(''),
    category: z.string().trim().max(80).optional().default('Other'),
    location: z.string().trim().max(160).optional().default(''),
    draft: z.string().trim().min(5).max(3000),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Write a short draft description first.' });
    return;
  }

  try {
    const improved = await improveComplaintDescription(parsed.data);
    res.json({ improved });
  } catch (err) {
    console.error('Gemini improve description failed:', err);
    res.status(503).json({ error: 'AI writing assistant is temporarily unavailable.' });
  }
});

app.post(
  '/api/ai/admin-insights',
  requireAuth,
  requireRole('admin'),
  async (_req: AuthedRequest, res) => {
    try {
      const report = await computeReports();
      const insights = await generateAdminInsights(report as unknown as Record<string, unknown>);
      res.json({ insights });
    } catch (err) {
      console.error('Gemini admin insights failed:', err);
      res.status(503).json({ error: 'AI dashboard insights are temporarily unavailable.' });
    }
  },
);

// ========================
// ADMIN REPORTS & ANALYTICS
// ========================

async function computeReports(fromDate?: string, toDate?: string) {
  const conditions = [];
  if (fromDate) {
    const d = new Date(fromDate);
    if (!Number.isNaN(d.getTime())) conditions.push(gte(complaints.createdAt, d));
  }
  if (toDate) {
    const d = new Date(toDate);
    if (!Number.isNaN(d.getTime())) {
      d.setHours(23, 59, 59, 999);
      conditions.push(lte(complaints.createdAt, d));
    }
  }

  const allComplaints =
    conditions.length > 0
      ? await db.select().from(complaints).where(and(...conditions))
      : await db.select().from(complaints);

  const allUsers = await db.select().from(users);
  const allFeedback = await db.select().from(feedback);

  const summary = {
    total: allComplaints.length,
    submitted: allComplaints.filter((c) => c.status === 'Submitted').length,
    underReview: allComplaints.filter((c) => c.status === 'Under Review').length,
    assigned: allComplaints.filter((c) => c.status === 'Assigned').length,
    inProgress: allComplaints.filter((c) => c.status === 'In Progress').length,
    resolved: allComplaints.filter((c) => c.status === 'Resolved').length,
    rejected: allComplaints.filter((c) => c.status === 'Rejected').length,
    urgent: allComplaints.filter((c) => c.priority === 'Urgent').length,
    pending: allComplaints.filter(
      (c) => c.status !== 'Resolved' && c.status !== 'Rejected',
    ).length,
    students: allUsers.filter((u) => u.role === 'student').length,
    staff: allUsers.filter((u) => u.role === 'staff').length,
    admins: allUsers.filter((u) => u.role === 'admin').length,
    averageRating:
      allFeedback.length > 0
        ? Number((allFeedback.reduce((acc, f) => acc + f.rating, 0) / allFeedback.length).toFixed(2))
        : 0,
    feedbackCount: allFeedback.length,
  };

  const deptMap = new Map<string, { name: string; count: number; resolved: number }>();
  const catMap = new Map<string, number>();
  const priMap = new Map<string, number>(COMPLAINT_PRIORITIES.map((p) => [p, 0]));
  const monthMap = new Map<string, { month: string; total: number; resolved: number }>();

  for (const c of allComplaints) {
    const dEntry = deptMap.get(c.department) || { name: c.department, count: 0, resolved: 0 };
    dEntry.count += 1;
    if (c.status === 'Resolved') dEntry.resolved += 1;
    deptMap.set(c.department, dEntry);

    catMap.set(c.category, (catMap.get(c.category) ?? 0) + 1);
    priMap.set(c.priority, (priMap.get(c.priority) ?? 0) + 1);

    const mKey = `${c.createdAt.getFullYear()}-${String(c.createdAt.getMonth() + 1).padStart(2, '0')}`;
    const mEntry = monthMap.get(mKey) || { month: mKey, total: 0, resolved: 0 };
    mEntry.total += 1;
    if (c.status === 'Resolved') mEntry.resolved += 1;
    monthMap.set(mKey, mEntry);
  }

  const staffWorkload = allUsers
    .filter((u) => u.role === 'staff')
    .map((s) => {
      const assignedList = allComplaints.filter((c) => c.assignedStaffId === s.id);
      return {
        id: s.id,
        name: s.fullName,
        department: s.department,
        assigned: assignedList.filter((c) => c.status !== 'Resolved' && c.status !== 'Rejected').length,
        resolved: assignedList.filter((c) => c.status === 'Resolved').length,
      };
    });

  const ratingDistribution = [1, 2, 3, 4, 5].map((r) => ({
    rating: r,
    count: allFeedback.filter((f) => f.rating === r).length,
  }));

  return {
    summary,
    byDepartment: Array.from(deptMap.values()).sort((a, b) => b.count - a.count),
    byCategory: Array.from(catMap.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count),
    byPriority: COMPLAINT_PRIORITIES.map((name) => ({ name, count: priMap.get(name) ?? 0 })),
    byMonth: Array.from(monthMap.values()).sort((a, b) => a.month.localeCompare(b.month)),
    staffWorkload,
    ratingDistribution,
  };
}

app.get('/api/admin/reports', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const data = await computeReports(
      req.query.from ? String(req.query.from) : undefined,
      req.query.to ? String(req.query.to) : undefined,
    );
    res.json(data);
  } catch (err) {
    console.error('Reports fetch failed:', err);
    res.status(500).json({ error: 'Unable to generate reports.' });
  }
});

app.get('/api/admin/reports/csv', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const fromDate = req.query.from ? new Date(String(req.query.from)) : null;
    const toDate = req.query.to ? new Date(String(req.query.to)) : null;
    const conditions = [];
    if (fromDate && !Number.isNaN(fromDate.getTime())) {
      conditions.push(gte(complaints.createdAt, fromDate));
    }
    if (toDate && !Number.isNaN(toDate.getTime())) {
      toDate.setHours(23, 59, 59, 999);
      conditions.push(lte(complaints.createdAt, toDate));
    }
    const rows =
      conditions.length > 0
        ? await db.select().from(complaints).where(and(...conditions)).orderBy(desc(complaints.createdAt))
        : await db.select().from(complaints).orderBy(desc(complaints.createdAt));

    const header = [
      'Reference ID',
      'Title',
      'Reporter',
      'Reporter Role',
      'Category',
      'Department',
      'Location',
      'Priority',
      'Status',
      'Submitted At',
      'Resolved At',
    ].join(',');

    const lines = rows.map((r) =>
      [
        r.referenceId,
        r.title,
        r.reporterName,
        r.reporterRole,
        r.category,
        r.department,
        r.location,
        r.priority,
        r.status,
        r.createdAt.toISOString(),
        r.resolvedAt ? r.resolvedAt.toISOString() : '',
      ]
        .map(escapeCsvCell)
        .join(','),
    );

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="campusfix-complaints-report.csv"');
    res.send([header, ...lines].join('\n'));
  } catch (err) {
    console.error('CSV export failed:', err);
    res.status(500).json({ error: 'Unable to export CSV.' });
  }
});

// ========================
// ADMIN MANAGEMENT ROUTES
// ========================

app.get('/api/admin/users', requireAuth, requireRole('admin'), async (req, res) => {
  const roleFilter = req.query.role ? String(req.query.role) : '';
  try {
    const rows =
      roleFilter && ['student', 'staff', 'admin'].includes(roleFilter)
        ? await db.select().from(users).where(eq(users.role, roleFilter)).orderBy(desc(users.createdAt))
        : await db.select().from(users).orderBy(desc(users.createdAt));
    res.json({ users: rows.map(sanitizeUser) });
  } catch (err) {
    console.error('Admin users fetch failed:', err);
    res.status(500).json({ error: 'Unable to load user directory.' });
  }
});

app.get('/api/admin/staff-list', requireAuth, requireRole('admin'), async (_req, res) => {
  try {
    const rows = await db
      .select()
      .from(users)
      .where(and(eq(users.role, 'staff'), eq(users.isActive, true)))
      .orderBy(users.fullName);
    res.json({ staff: rows.map(sanitizeUser) });
  } catch (err) {
    console.error('Staff list fetch failed:', err);
    res.status(500).json({ error: 'Unable to load staff list.' });
  }
});

app.patch('/api/admin/users/:id/status', requireAuth, requireRole('admin'), async (req: AuthedRequest, res) => {
  const targetId = Number(req.params.id);
  const schema = z.object({ isActive: z.boolean() });
  const parsed = schema.safeParse(req.body);
  if (!Number.isInteger(targetId) || !parsed.success) {
    res.status(400).json({ error: 'Invalid user status update.' });
    return;
  }

  try {
    const [target] = await db.select().from(users).where(eq(users.id, targetId)).limit(1);
    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    if (target.role === 'admin' && !parsed.data.isActive) {
      const [activeAdmins] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(users)
        .where(and(eq(users.role, 'admin'), eq(users.isActive, true)));
      if ((activeAdmins?.count ?? 0) <= 1) {
        res.status(400).json({ error: 'The last active Administrator cannot be deactivated.' });
        return;
      }
    }

    const [updated] = await db
      .update(users)
      .set({ isActive: parsed.data.isActive, updatedAt: new Date() })
      .where(eq(users.id, targetId))
      .returning();

    await writeAuditLog({
      actorId: req.authUser!.id,
      actorEmail: req.authUser!.email,
      actorRole: 'admin',
      action: parsed.data.isActive ? 'user_activated' : 'user_deactivated',
      entityType: 'user',
      entityId: target.id,
      details: `${target.email} (${target.role}) set to ${parsed.data.isActive ? 'active' : 'inactive'}.`,
      ipAddress: getClientIp(req.headers, req.socket.remoteAddress),
    });

    res.json({ user: sanitizeUser(updated) });
  } catch (err) {
    console.error('Update user status failed:', err);
    res.status(500).json({ error: 'Unable to update user status.' });
  }
});

app.get('/api/admin/invitations', requireAuth, requireRole('admin'), async (_req, res) => {
  try {
    const rows = await db
      .select()
      .from(adminInvitations)
      .orderBy(desc(adminInvitations.createdAt));
    res.json({
      invitations: rows.map((inv) => ({
        id: inv.id,
        email: inv.email,
        fullName: inv.fullName,
        expiresAt: inv.expiresAt.toISOString(),
        acceptedAt: inv.acceptedAt ? inv.acceptedAt.toISOString() : null,
        revokedAt: inv.revokedAt ? inv.revokedAt.toISOString() : null,
        createdAt: inv.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    console.error('Invitations fetch failed:', err);
    res.status(500).json({ error: 'Unable to load invitations.' });
  }
});

app.post('/api/admin/invitations', requireAuth, requireRole('admin'), async (req: AuthedRequest, res) => {
  const schema = z.object({
    fullName: z.string().trim().min(2).max(100),
    email: z.string().trim().email().max(150),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a valid full name and email address.' });
    return;
  }

  try {
    const email = parsed.data.email.toLowerCase();
    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const rawToken = generateOpaqueToken(28);
    const expiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000);
    const [created] = await db
      .insert(adminInvitations)
      .values({
        email,
        fullName: parsed.data.fullName,
        tokenHash: hashToken(rawToken),
        invitedById: req.authUser!.id,
        expiresAt,
      })
      .returning();

    await writeAuditLog({
      actorId: req.authUser!.id,
      actorEmail: req.authUser!.email,
      actorRole: 'admin',
      action: 'admin_invited',
      entityType: 'admin_invitation',
      entityId: created.id,
      details: `Invited ${email} as administrator.`,
      ipAddress: getClientIp(req.headers, req.socket.remoteAddress),
    });

    res.status(201).json({
      invitation: {
        id: created.id,
        email: created.email,
        fullName: created.fullName,
        expiresAt: created.expiresAt.toISOString(),
        acceptedAt: null,
        revokedAt: null,
        createdAt: created.createdAt.toISOString(),
      },
      // Returned once so inviting admin can securely share it when email SMTP is unconfigured
      inviteToken: rawToken,
    });
  } catch (err) {
    console.error('Create admin invite failed:', err);
    res.status(500).json({ error: 'Unable to create admin invitation.' });
  }
});

app.delete('/api/admin/invitations/:id', requireAuth, requireRole('admin'), async (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) {
    res.status(400).json({ error: 'Invalid invitation ID.' });
    return;
  }
  try {
    await db
      .update(adminInvitations)
      .set({ revokedAt: new Date() })
      .where(eq(adminInvitations.id, id));
    await writeAuditLog({
      actorId: req.authUser!.id,
      actorEmail: req.authUser!.email,
      actorRole: 'admin',
      action: 'admin_invite_revoked',
      entityType: 'admin_invitation',
      entityId: id,
      ipAddress: getClientIp(req.headers, req.socket.remoteAddress),
    });
    res.json({ ok: true });
  } catch (err) {
    console.error('Revoke invite failed:', err);
    res.status(500).json({ error: 'Unable to revoke invitation.' });
  }
});

app.get('/api/admin/feedback', requireAuth, requireRole('admin'), async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: feedback.id,
        complaintId: feedback.complaintId,
        complaintRef: complaints.referenceId,
        complaintTitle: complaints.title,
        reporterId: feedback.reporterId,
        reporterName: complaints.reporterName,
        department: complaints.department,
        rating: feedback.rating,
        satisfactionLevel: feedback.satisfactionLevel,
        comments: feedback.comments,
        createdAt: feedback.createdAt,
      })
      .from(feedback)
      .innerJoin(complaints, eq(feedback.complaintId, complaints.id))
      .orderBy(desc(feedback.createdAt));

    res.json({
      feedback: rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
    });
  } catch (err) {
    console.error('Admin feedback fetch failed:', err);
    res.status(500).json({ error: 'Unable to load feedback.' });
  }
});

app.get('/api/admin/email-logs', requireAuth, requireRole('admin'), async (_req, res) => {
  try {
    const rows = await db
      .select()
      .from(emailDeliveryLogs)
      .orderBy(desc(emailDeliveryLogs.createdAt))
      .limit(100);
    res.json({
      logs: rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
    });
  } catch (err) {
    console.error('Email logs fetch failed:', err);
    res.status(500).json({ error: 'Unable to load email delivery logs.' });
  }
});

app.get('/api/admin/audit-logs', requireAuth, requireRole('admin'), async (_req, res) => {
  try {
    const rows = await db
      .select()
      .from(auditLogs)
      .orderBy(desc(auditLogs.createdAt))
      .limit(150);
    res.json({
      logs: rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
    });
  } catch (err) {
    console.error('Audit logs fetch failed:', err);
    res.status(500).json({ error: 'Unable to load audit logs.' });
  }
});

app.get('/api/admin/settings', requireAuth, requireRole('admin'), async (_req, res) => {
  try {
    const staffReg = await getSetting('staff_registration_enabled', 'true');
    res.json({
      staffRegistrationEnabled: staffReg === 'true',
      adminNotificationEmail: getAdminNotificationEmail(),
      resendConfigured: Boolean(process.env['RESEND_API_KEY']?.trim()),
      geminiConfigured: Boolean(
        process.env['GEMINI_API_KEY'] && process.env['GEMINI_API_KEY'] !== 'MY_GEMINI_API_KEY',
      ),
    });
  } catch (err) {
    console.error('Settings fetch failed:', err);
    res.status(500).json({ error: 'Unable to load settings.' });
  }
});

app.patch('/api/admin/settings', requireAuth, requireRole('admin'), async (req: AuthedRequest, res) => {
  const schema = z.object({ staffRegistrationEnabled: z.boolean() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid settings update.' });
    return;
  }

  try {
    await db
      .insert(appSettings)
      .values({
        key: 'staff_registration_enabled',
        value: parsed.data.staffRegistrationEnabled ? 'true' : 'false',
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: appSettings.key,
        set: {
          value: parsed.data.staffRegistrationEnabled ? 'true' : 'false',
          updatedAt: new Date(),
        },
      });

    await writeAuditLog({
      actorId: req.authUser!.id,
      actorEmail: req.authUser!.email,
      actorRole: 'admin',
      action: 'setting_updated',
      entityType: 'settings',
      entityId: 'staff_registration_enabled',
      details: `Staff self-registration set to ${parsed.data.staffRegistrationEnabled ? 'enabled' : 'disabled'}.`,
      ipAddress: getClientIp(req.headers, req.socket.remoteAddress),
    });

    res.json({ staffRegistrationEnabled: parsed.data.staffRegistrationEnabled });
  } catch (err) {
    console.error('Update settings failed:', err);
    res.status(500).json({ error: 'Unable to update settings.' });
  }
});

async function startServer() {
  if (process.env['NODE_ENV'] !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CampusFix server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start CampusFix server:', err);
  process.exit(1);
});
