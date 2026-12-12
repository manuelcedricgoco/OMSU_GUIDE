import { describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../../src/config/env.js';
import { createMailer } from '../../src/services/email.js';
import { ENV } from '../helpers/fakeSupabase.js';

const reply = (status, body) => ({ ok: status < 400, status, json: async () => body });
const message = { to: 'rosa@example.edu', subject: 'Hello', text: 'Hello', html: '<p>Hello</p>' };

describe('sending email', () => {
  it('asks Resend to send it', async () => {
    const request = vi.fn(async () => reply(200, { id: 'email-1' }));
    const mailer = createMailer(loadConfig({ ...ENV, RESEND_API_KEY: 're_test', EMAIL_FROM: 'OMSU-GUIDE <no-reply@guide.example>' }), request);
    expect(mailer.ready).toBe(true);
    await mailer.send(message);
    const [url, options] = request.mock.calls[0];
    expect(url).toBe('https://api.resend.com/emails');
    expect(options.headers.Authorization).toBe('Bearer re_test');
    expect(JSON.parse(options.body)).toEqual({ ...message, from: 'OMSU-GUIDE <no-reply@guide.example>', to: ['rosa@example.edu'] });
  });

  it('reports why Resend refused, without anyone’s address', async () => {
    const request = async () =>
      reply(403, { name: 'validation_error', message: 'You can only send testing emails to your own email address (owner@example.com).' });
    const mailer = createMailer(loadConfig({ ...ENV, RESEND_API_KEY: 're_test' }), request);
    await expect(mailer.send(message)).rejects.toThrow(
      'Resend did not accept the email (403 validation_error). You can only send testing emails to your own email address ([email address]).',
    );
  });

  it('is off without a key', () => {
    expect(createMailer(loadConfig(ENV)).ready).toBe(false);
  });
});

describe('where links in emails lead', () => {
  it('is the website, or else the first address that may use the API', () => {
    expect(loadConfig({ ...ENV, WEB_URL: 'https://guide.example/' }).webUrl).toBe('https://guide.example');
    expect(loadConfig({ ...ENV, CORS_ORIGINS: 'https://omsu-*.vercel.app, https://guide.example' }).webUrl).toBe('https://guide.example');
    expect(() => loadConfig({ ...ENV, WEB_URL: 'guide.example' })).toThrow(/WEB_URL/);
  });
});
