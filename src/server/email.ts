import { db } from '../db/index.ts';
import { emailDeliveryLogs } from '../db/schema.ts';
import { eq } from 'drizzle-orm';

export const DEFAULT_ADMIN_NOTIFICATION_EMAIL = 'sachingaddada6@gmail.com';

export function getAdminNotificationEmail(): string {
  const envEmail = process.env['ADMIN_NOTIFICATION_EMAIL']?.trim();
  return envEmail || DEFAULT_ADMIN_NOTIFICATION_EMAIL;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function sendAdminNewComplaintEmail(params: {
  complaintId: number;
  referenceId: string;
  reporterName: string;
  reporterRole: string;
  title: string;
  description: string;
  category: string;
  department: string;
  location: string;
  priority: string;
  createdAt: Date;
}): Promise<{ status: string }> {
  const recipientEmail = getAdminNotificationEmail();
  const dedupeKey = `new-complaint:${params.referenceId}:${recipientEmail}`;
  const subject = `New CampusFix Complaint – ${params.referenceId}`;

  // Duplicate-send protection
  const existing = await db
    .select({ id: emailDeliveryLogs.id, status: emailDeliveryLogs.status })
    .from(emailDeliveryLogs)
    .where(eq(emailDeliveryLogs.dedupeKey, dedupeKey))
    .limit(1);

  if (existing.length > 0) {
    return { status: existing[0].status };
  }

  const resendApiKey = process.env['RESEND_API_KEY']?.trim();
  const fromEmail = process.env['RESEND_FROM_EMAIL']?.trim() || 'CampusFix Alerts <onboarding@resend.dev>';
  const appUrl = (process.env['APP_URL'] || 'http://localhost:3000').replace(/\/$/, '');
  const adminLink = `${appUrl}/?view=admin&ref=${encodeURIComponent(params.referenceId)}`;

  if (!resendApiKey) {
    await db
      .insert(emailDeliveryLogs)
      .values({
        complaintId: params.complaintId,
        recipientEmail,
        subject,
        status: 'skipped_no_key',
        dedupeKey,
        attempts: 0,
        errorMessage: 'RESEND_API_KEY is not configured in environment variables.',
      })
      .onConflictDoNothing();
    return { status: 'skipped_no_key' };
  }

  const html = `
    <div style="font-family: 'DM Sans', Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #F4F7FB; padding: 24px;">
      <div style="background: #101B35; color: #FFFFFF; padding: 20px 24px; border-radius: 8px 8px 0 0;">
        <h1 style="margin: 0; font-size: 18px;">CampusFix New Complaint Alert</h1>
        <p style="margin: 4px 0 0; color: #00D9FF; font-size: 13px;">Reference: ${escapeHtml(params.referenceId)}</p>
      </div>
      <div style="background: #FFFFFF; padding: 24px; border: 1px solid #E2E8F0; border-top: none; border-radius: 0 0 8px 8px; color: #101B35;">
        <p style="margin: 0 0 16px; font-size: 14px;">A new complaint has been submitted and awaits administrative review.</p>
        <table style="width: 100%; border-collapse: collapse; font-size: 13px;">
          <tr><td style="padding: 6px 0; color: #64748B; width: 140px;">Reference ID</td><td style="padding: 6px 0; font-weight: 600;">${escapeHtml(params.referenceId)}</td></tr>
          <tr><td style="padding: 6px 0; color: #64748B;">Reporter</td><td style="padding: 6px 0;">${escapeHtml(params.reporterName)} (${escapeHtml(params.reporterRole)})</td></tr>
          <tr><td style="padding: 6px 0; color: #64748B;">Title</td><td style="padding: 6px 0; font-weight: 600;">${escapeHtml(params.title)}</td></tr>
          <tr><td style="padding: 6px 0; color: #64748B;">Category</td><td style="padding: 6px 0;">${escapeHtml(params.category)}</td></tr>
          <tr><td style="padding: 6px 0; color: #64748B;">Department</td><td style="padding: 6px 0;">${escapeHtml(params.department)}</td></tr>
          <tr><td style="padding: 6px 0; color: #64748B;">Location</td><td style="padding: 6px 0;">${escapeHtml(params.location)}</td></tr>
          <tr><td style="padding: 6px 0; color: #64748B;">Priority</td><td style="padding: 6px 0; font-weight: 600;">${escapeHtml(params.priority)}</td></tr>
          <tr><td style="padding: 6px 0; color: #64748B;">Submitted</td><td style="padding: 6px 0;">${escapeHtml(params.createdAt.toUTCString())}</td></tr>
        </table>
        <div style="margin-top: 16px; padding: 12px 14px; background: #F4F7FB; border-radius: 6px; font-size: 13px; line-height: 1.5;">
          ${escapeHtml(params.description)}
        </div>
        <a href="${escapeHtml(adminLink)}" style="display: inline-block; margin-top: 20px; background: #101B35; color: #FFFFFF; text-decoration: none; padding: 10px 18px; border-radius: 6px; font-size: 13px; font-weight: 600;">
          Open Admin Dashboard
        </a>
      </div>
    </div>
  `;

  let attempts = 0;
  let lastError: string | null = null;
  let providerMessageId: string | null = null;
  let finalStatus = 'failed';

  while (attempts < 3) {
    attempts += 1;
    try {
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [recipientEmail],
          subject,
          html,
        }),
      });

      if (resp.ok) {
        const data = (await resp.json()) as { id?: string };
        providerMessageId = data.id || null;
        finalStatus = 'sent';
        lastError = null;
        break;
      }

      const errText = await resp.text();
      lastError = `HTTP ${resp.status}: ${errText.slice(0, 240)}`;
      if (resp.status >= 400 && resp.status < 500) break;
    } catch (err) {
      lastError = err instanceof Error ? err.message.slice(0, 240) : 'Network failure';
    }
    if (attempts < 3) {
      await new Promise((r) => setTimeout(r, 400 * attempts));
    }
  }

  await db
    .insert(emailDeliveryLogs)
    .values({
      complaintId: params.complaintId,
      recipientEmail,
      subject,
      status: finalStatus,
      dedupeKey,
      attempts,
      providerMessageId,
      errorMessage: lastError,
    })
    .onConflictDoNothing();

  return { status: finalStatus };
}
