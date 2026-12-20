import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const SESSION_SECRET = process.env['SESSION_SECRET'] || crypto.randomBytes(32).toString('hex');
const SESSION_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours

export const UPLOADS_ROOT = path.resolve(process.cwd(), 'private_uploads');

export function ensureUploadsDir(): void {
  if (!fs.existsSync(UPLOADS_ROOT)) {
    fs.mkdirSync(UPLOADS_ROOT, { recursive: true });
  }
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string | null | undefined): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function generateOpaqueToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

export interface SessionPayload {
  userId: number;
  email: string;
  role: 'student' | 'staff' | 'admin';
  exp: number;
}

export function signSessionToken(payload: Omit<SessionPayload, 'exp'>): string {
  const fullPayload: SessionPayload = {
    ...payload,
    exp: Date.now() + SESSION_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `cfx.${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  if (!token || !token.startsWith('cfx.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed.userId || !parsed.exp || parsed.exp < Date.now()) return null;
    if (!['student', 'staff', 'admin'].includes(parsed.role)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  const trimmed = str.replace(/\r?\n/g, ' ');
  const neutralized = /^[=+\-@\t\r]/.test(trimmed) ? `'${trimmed}` : trimmed;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

const ALLOWED_IMAGE_MIME: Record<string, { ext: string; magic: (b: Buffer) => boolean }> = {
  'image/jpeg': {
    ext: '.jpg',
    magic: (b) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  },
  'image/png': {
    ext: '.png',
    magic: (b) =>
      b.length >= 8 &&
      b[0] === 0x89 &&
      b[1] === 0x50 &&
      b[2] === 0x4e &&
      b[3] === 0x47 &&
      b[4] === 0x0d &&
      b[5] === 0x0a &&
      b[6] === 0x1a &&
      b[7] === 0x0a,
  },
  'image/webp': {
    ext: '.webp',
    magic: (b) =>
      b.length >= 12 &&
      b.subarray(0, 4).toString('ascii') === 'RIFF' &&
      b.subarray(8, 12).toString('ascii') === 'WEBP',
  },
};

export function saveValidatedImage(dataUrl: string, originalName: string): {
  filename: string;
  originalName: string;
} {
  ensureUploadsDir();
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl);
  if (!match) {
    throw new Error('Only JPEG, PNG, and WebP images are supported.');
  }
  const mime = match[1];
  const base64Body = match[2].replace(/\s+/g, '');
  const buf = Buffer.from(base64Body, 'base64');

  if (buf.length === 0 || buf.length > 4 * 1024 * 1024) {
    throw new Error('Image size must be between 1 byte and 4 MB.');
  }

  const spec = ALLOWED_IMAGE_MIME[mime];
  if (!spec || !spec.magic(buf)) {
    throw new Error('Uploaded file content does not match a valid image format.');
  }

  const safeFilename = `${crypto.randomUUID()}${spec.ext}`;
  const targetPath = path.resolve(UPLOADS_ROOT, safeFilename);
  if (!targetPath.startsWith(UPLOADS_ROOT + path.sep)) {
    throw new Error('Invalid upload target path.');
  }
  fs.writeFileSync(targetPath, buf);

  const cleanOriginal = path.basename(originalName || 'evidence').replace(/[^\w.\- ]/g, '_').slice(0, 120);
  return { filename: safeFilename, originalName: cleanOriginal || `evidence${spec.ext}` };
}

export function resolveSafeUploadPath(filename: string): string | null {
  if (!/^[0-9a-f-]{36}\.(?:jpg|png|webp)$/i.test(filename)) return null;
  const resolved = path.resolve(UPLOADS_ROOT, filename);
  if (!resolved.startsWith(UPLOADS_ROOT + path.sep)) return null;
  return resolved;
}

export function getClientIp(headers: Record<string, string | string[] | undefined>, fallback?: string): string {
  const fwd = headers['x-forwarded-for'];
  const raw = Array.isArray(fwd) ? fwd[0] : fwd?.split(',')[0];
  return (raw?.trim() || fallback || 'unknown').slice(0, 64);
}
