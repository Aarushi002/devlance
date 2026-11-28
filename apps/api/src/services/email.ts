import { createHmac } from 'node:crypto';
import { brand } from '@devlance/shared';
import nodemailer, { type Transporter } from 'nodemailer';
import { Resend } from 'resend';
import { env } from '../config/env.js';
import { logger } from '../lib/logger.js';

/**
 * Transactional email. Templates are plain text plus a minimal HTML version; every interpolated
 * value is HTML-escaped. Delivery failures surface as exceptions to the caller (normally a
 * pg-boss job, which retries) and never roll back the business operation that triggered them.
 */
export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

let smtp: Transporter | null = null;
let resend: Resend | null = null;

export async function sendEmail(message: EmailMessage): Promise<void> {
  switch (env.EMAIL_TRANSPORT) {
    case 'smtp': {
      smtp ??= nodemailer.createTransport(env.SMTP_URL);
      await smtp.sendMail({ from: env.EMAIL_FROM, ...message });
      break;
    }
    case 'resend': {
      resend ??= new Resend(env.RESEND_API_KEY);
      const { error } = await resend.emails.send({ from: env.EMAIL_FROM, ...message });
      if (error) throw new Error(`Email provider rejected message: ${error.name}`);
      break;
    }
    case 'relay': {
      // Body and timestamp are signed with a shared secret; the relay rejects stale or unsigned
      // requests (see api/mail-relay.js). The relay chooses the sender address itself.
      const body = JSON.stringify(message);
      const timestamp = String(Date.now());
      const signature = createHmac('sha256', env.MAIL_RELAY_SECRET)
        .update(`${timestamp}.${body}`)
        .digest('hex');
      const res = await fetch(env.MAIL_RELAY_URL!, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-relay-timestamp': timestamp,
          'x-relay-signature': signature,
        },
        body,
        signal: AbortSignal.timeout(20_000),
      });
      if (!res.ok) throw new Error(`Email relay returned ${res.status}`);
      break;
    }
    case 'log':
      logger.info({ to: '[redacted]', subject: message.subject }, 'email (log transport)');
      break;
  }
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

interface TemplateInput {
  to: string;
  subject: string;
  greetingName?: string | null;
  paragraphs: string[];
  action?: { label: string; url: string };
  footnote?: string;
}

/** Renders the single house email layout: no tracking pixels, no remote images. */
export function renderEmail(input: TemplateInput): EmailMessage {
  const greeting = input.greetingName ? `Hi ${input.greetingName},` : 'Hello,';
  const textParts = [greeting, '', ...input.paragraphs.flatMap((p) => [p, ''])];
  if (input.action) textParts.push(`${input.action.label}: ${input.action.url}`, '');
  if (input.footnote) textParts.push(input.footnote, '');
  textParts.push(`— ${brand.name}`);

  const p = (s: string) => `<p style="margin:0 0 16px;line-height:1.55">${escapeHtml(s)}</p>`;
  const button = input.action
    ? `<p style="margin:24px 0"><a href="${escapeHtml(input.action.url)}" style="background:#1f4d3f;color:#ffffff;padding:10px 18px;border-radius:4px;text-decoration:none;font-weight:600">${escapeHtml(input.action.label)}</a></p>
       <p style="margin:0 0 16px;font-size:13px;color:#5c5a55">If the button does not work, copy this link into your browser:<br>${escapeHtml(input.action.url)}</p>`
    : '';
  const html = `<!doctype html><html><body style="margin:0;background:#f7f5f0;font-family:Arial,Helvetica,sans-serif;color:#1c1b19">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e4e0d6;border-radius:6px">
<tr><td style="padding:24px 32px;border-bottom:1px solid #e4e0d6;font-family:Georgia,serif;font-size:20px;font-weight:600">${escapeHtml(brand.name)}</td></tr>
<tr><td style="padding:28px 32px;font-size:15px">${p(greeting)}${input.paragraphs.map(p).join('')}${button}${input.footnote ? `<p style="margin:16px 0 0;font-size:13px;color:#5c5a55">${escapeHtml(input.footnote)}</p>` : ''}</td></tr>
</table></td></tr></table></body></html>`;

  return { to: input.to, subject: input.subject, text: textParts.join('\n'), html };
}
