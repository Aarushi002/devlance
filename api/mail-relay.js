// Vercel Function: signed email relay for the free hosting setup.
//
// Render's free web services block outbound SMTP, so the DevLance API posts each transactional
// email here over HTTPS and this function sends it through Gmail SMTP. Only the API can use it:
// every request must carry an HMAC-SHA256 signature of `${timestamp}.${body}` made with
// MAIL_RELAY_SECRET, and the timestamp must be within five minutes. The sender address is fixed
// by EMAIL_FROM here; callers cannot choose it.
//
// Environment (Vercel → Project → Settings → Environment Variables, Production only):
//   MAIL_RELAY_SECRET  same value as on the Render API (>= 32 random characters)
//   SMTP_URL           smtps://<gmail address>:<app password>@smtp.gmail.com:465
//   EMAIL_FROM         DevLance <gmail address>
import { createHmac, timingSafeEqual } from 'node:crypto';
import nodemailer from 'nodemailer';

const MAX_BODY_BYTES = 64 * 1024;
const MAX_SKEW_MS = 5 * 60 * 1000;
const EMAIL = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/;

let transport;

function reply(status, error) {
  return Response.json(error ? { error } : { ok: true }, {
    status,
    headers: { 'cache-control': 'no-store' },
  });
}

function validSignature(secret, timestamp, body, signature) {
  const expected = createHmac('sha256', secret).update(`${timestamp}.${body}`).digest();
  const given = Buffer.from(signature, 'hex');
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export async function POST(request) {
  const secret = process.env.MAIL_RELAY_SECRET ?? '';
  const smtpUrl = process.env.SMTP_URL ?? '';
  const from = process.env.EMAIL_FROM ?? '';
  if (secret.length < 32 || !smtpUrl.startsWith('smtps://') || !from) {
    return reply(503, 'relay not configured');
  }

  const timestamp = request.headers.get('x-relay-timestamp') ?? '';
  const signature = request.headers.get('x-relay-signature') ?? '';
  const sentAt = Number(timestamp);
  if (!/^\d{13}$/.test(timestamp) || Math.abs(Date.now() - sentAt) > MAX_SKEW_MS) {
    return reply(401, 'stale or missing timestamp');
  }
  if (!/^[0-9a-f]{64}$/.test(signature)) return reply(401, 'bad signature');

  const body = await request.text();
  if (Buffer.byteLength(body) > MAX_BODY_BYTES) return reply(413, 'too large');
  if (!validSignature(secret, timestamp, body, signature)) return reply(401, 'bad signature');

  let message;
  try {
    message = JSON.parse(body);
  } catch {
    return reply(400, 'invalid json');
  }
  const { to, subject, text, html } = message ?? {};
  if (
    typeof to !== 'string' ||
    to.length > 254 ||
    !EMAIL.test(to) ||
    typeof subject !== 'string' ||
    subject.length > 200 ||
    /[\r\n]/.test(subject) ||
    typeof text !== 'string' ||
    typeof html !== 'string'
  ) {
    return reply(400, 'invalid message');
  }

  transport ??= nodemailer.createTransport(smtpUrl);
  try {
    await transport.sendMail({ from, to, subject, text, html });
  } catch (error) {
    // Never echo SMTP details (they can include the account name) to the caller.
    console.error('mail relay: send failed', error?.code ?? 'unknown');
    return reply(502, 'send failed');
  }
  return reply(200);
}
