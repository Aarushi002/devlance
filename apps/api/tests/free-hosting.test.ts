import { createHmac } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST } from '../../../api/mail-relay.js';
import { isDeclaredTypeAllowed, matchDetectedType } from '../src/modules/files/file-policy.js';

describe('uploads without a malware scanner', () => {
  it('accepts only raster images when scanning is disabled', () => {
    expect(isDeclaredTypeAllowed('DELIVERABLE', 'photo.png', false)).toBe(true);
    expect(isDeclaredTypeAllowed('DELIVERABLE', 'brief.pdf', false)).toBe(false);
    expect(isDeclaredTypeAllowed('DELIVERABLE', 'code.zip', false)).toBe(false);
    expect(isDeclaredTypeAllowed('DELIVERABLE', 'brief.pdf', true)).toBe(true);
    expect(matchDetectedType('JOB_ATTACHMENT', 'a.pdf', 'application/pdf', false)).toBeNull();
    expect(matchDetectedType('JOB_ATTACHMENT', 'a.jpg', 'image/jpeg', false)?.mime).toBe(
      'image/jpeg',
    );
  });
});

describe('mail relay function', () => {
  const secret = 'x'.repeat(40);
  const saved = { ...process.env };

  beforeAll(() => {
    process.env['MAIL_RELAY_SECRET'] = secret;
    process.env['SMTP_URL'] = 'smtps://user:pass@127.0.0.1:9';
    process.env['EMAIL_FROM'] = 'DevLance <sender@example.com>';
  });
  afterAll(() => {
    process.env = saved;
  });

  function signedRequest(body: string, opts: { timestamp?: string; key?: string } = {}) {
    const timestamp = opts.timestamp ?? String(Date.now());
    const signature = createHmac('sha256', opts.key ?? secret)
      .update(`${timestamp}.${body}`)
      .digest('hex');
    return new Request('https://site.example/api/mail-relay', {
      method: 'POST',
      headers: { 'x-relay-timestamp': timestamp, 'x-relay-signature': signature },
      body,
    });
  }

  it('rejects unsigned requests', async () => {
    const res = await POST(new Request('https://site.example/api/mail-relay', { method: 'POST' }));
    expect(res.status).toBe(401);
  });

  it('rejects a signature made with another key', async () => {
    const res = await POST(signedRequest('{}', { key: 'y'.repeat(40) }));
    expect(res.status).toBe(401);
  });

  it('rejects stale timestamps (replay window)', async () => {
    const res = await POST(signedRequest('{}', { timestamp: String(Date.now() - 10 * 60_000) }));
    expect(res.status).toBe(401);
  });

  it('rejects header injection in the subject even when signed', async () => {
    const body = JSON.stringify({
      to: 'a@example.com',
      subject: 'Hi\r\nBcc: victim@example.com',
      text: 't',
      html: 'h',
    });
    const res = await POST(signedRequest(body));
    expect(res.status).toBe(400);
  });

  it('refuses to run without configuration', async () => {
    process.env['MAIL_RELAY_SECRET'] = 'short';
    const res = await POST(signedRequest('{}', { key: 'short' }));
    expect(res.status).toBe(503);
    process.env['MAIL_RELAY_SECRET'] = secret;
  });
});
