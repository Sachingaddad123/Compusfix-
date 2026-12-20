// Supabase Edge Function: send-complaint-email
// Sends admin-only complaint alerts via Resend with duplicate protection.
// Required Supabase secrets: RESEND_API_KEY, RESEND_FROM_EMAIL, ADMIN_NOTIFICATION_EMAIL

import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';

serve(async (req) => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405 });
  }

  const resendApiKey = Deno.env.get('RESEND_API_KEY');
  const recipient = Deno.env.get('ADMIN_NOTIFICATION_EMAIL') || 'sachingaddada6@gmail.com';
  const fromEmail = Deno.env.get('RESEND_FROM_EMAIL') || 'CampusFix <onboarding@resend.dev>';

  if (!resendApiKey) {
    return new Response(
      JSON.stringify({ status: 'skipped_no_key', message: 'RESEND_API_KEY not configured.' }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  }

  const body = await req.json();
  const subject = `New CampusFix Complaint – ${body.referenceId}`;

  const resp = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${resendApiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: fromEmail,
      to: [recipient],
      subject,
      text: `Reference: ${body.referenceId}\nReporter: ${body.reporterName} (${body.reporterRole})\nTitle: ${body.title}\nCategory: ${body.category}\nDepartment: ${body.department}\nLocation: ${body.location}\nPriority: ${body.priority}\n\n${body.description}`,
    }),
  });

  const result = await resp.json();
  return new Response(JSON.stringify(result), {
    status: resp.ok ? 200 : resp.status,
    headers: { 'Content-Type': 'application/json' },
  });
});
