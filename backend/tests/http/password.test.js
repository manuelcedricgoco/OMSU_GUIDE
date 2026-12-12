import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { buildTestApp, filterValue, staffProfile } from '../helpers/fakeSupabase.js';

const rosa = staffProfile({ email: 'rosa@example.edu', full_name: 'Rosa <Rep>', role: 'content_admin' });
const former = staffProfile({ email: 'former@example.edu', is_active: false });
const staff = { rosa, former };
const TOKEN = 'one-time-token-for-tests-00';

const forgot = (app, email, language) => request(app).post('/api/v1/password/forgot').send({ email, language });
const reset = (app, body) => request(app).post('/api/v1/password/reset').send({ token: TOKEN, password: 'MyOwnPassword2026', ...body });

function buildWithMailer(options) {
  const mailer = { ready: true, send: vi.fn(async () => {}) };
  return { mailer, ...buildTestApp({ staff, mailer, ...options }) };
}

describe('asking for a new password', () => {
  it('emails a link that only the person who reads the email can use', async () => {
    const { app, mailer, serviceDb } = buildWithMailer({ env: { WEB_URL: 'https://guide.example/' } });
    const res = await forgot(app, 'Rosa@Example.edu');
    expect(res.status).toBe(202);
    expect(res.body).toEqual({ data: { received: true } });
    expect(res.headers['cache-control']).toBe('no-store');
    await vi.waitFor(() => expect(mailer.send).toHaveBeenCalledTimes(1));

    expect(serviceDb.authCalls).toEqual([{ op: 'generateLink', params: { type: 'recovery', email: 'rosa@example.edu' } }]);
    const [message] = mailer.send.mock.calls[0];
    expect(message.to).toBe('rosa@example.edu');
    // After the #, so it never reaches a web server's log.
    const link = `https://guide.example/staff/reset-password#token=${TOKEN}`;
    expect(message.text).toContain(link);
    expect(message.html).toContain(`href="${link}"`);
    expect(message.html).toContain('Hello Rosa &lt;Rep&gt;,');
    expect(message.subject).toBe('Choose a new OMSU-GUIDE password');
  });

  it('writes the email in Tagalog for people who read the site in Tagalog', async () => {
    const { app, mailer } = buildWithMailer();
    await forgot(app, rosa.email, 'fil');
    await vi.waitFor(() => expect(mailer.send).toHaveBeenCalledTimes(1));
    expect(mailer.send.mock.calls[0][0].subject).toBe('Pumili ng bagong password sa OMSU-GUIDE');
  });

  it('never says which addresses have an account', async () => {
    const { app, mailer, serviceDb } = buildWithMailer();
    const answers = [await forgot(app, 'nobody@example.edu'), await forgot(app, former.email), await forgot(app, rosa.email)];
    for (const res of answers) {
      expect(res.status).toBe(202);
      expect(res.body).toEqual({ data: { received: true } });
    }
    await vi.waitFor(() => expect(mailer.send).toHaveBeenCalledTimes(1));
    expect(mailer.send.mock.calls[0][0].to).toBe(rosa.email);
    expect(serviceDb.authCalls).toHaveLength(1);
  });

  it('does not fill an inbox', async () => {
    const { app, mailer, serviceDb } = buildWithMailer();
    for (let count = 0; count < 5; count += 1) expect((await forgot(app, rosa.email)).status).toBe(202);
    await vi.waitFor(() => expect(serviceDb.queries('profiles', 'select')).toHaveLength(5));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(mailer.send).toHaveBeenCalledTimes(3);
  });

  it('says so when emails are not set up', async () => {
    const { app } = buildTestApp({ staff, mailer: { ready: false } });
    const res = await forgot(app, rosa.email);
    expect(res.status).toBe(503);
    expect(res.body.error.message).toContain('Ask the system administrator');
  });

  it('keeps working when the email service fails', async () => {
    const mailer = { ready: true, send: vi.fn().mockRejectedValueOnce(new Error('Resend did not accept the email (403).')).mockResolvedValue() };
    const { app } = buildTestApp({ staff, mailer });
    expect((await forgot(app, rosa.email)).status).toBe(202);
    expect((await forgot(app, rosa.email)).status).toBe(202);
    await vi.waitFor(() => expect(mailer.send).toHaveBeenCalledTimes(2));
  });

  it('needs a real email address', async () => {
    const { app } = buildWithMailer();
    const res = await forgot(app, 'rosa');
    expect(res.status).toBe(400);
    expect(res.body.error.details).toEqual([{ field: 'email', message: 'Enter a valid email address.' }]);
  });
});

describe('choosing a new password', () => {
  it('works once, and is recorded as done by the person themself', async () => {
    const { app, serviceDb, actors } = buildWithMailer({ recovery: { [TOKEN]: rosa.id } });
    const res = await reset(app);
    expect(res.status).toBe(200);
    expect(serviceDb.authCalls).toEqual([{ op: 'updateUserById', id: rosa.id, attributes: { password: 'MyOwnPassword2026' } }]);
    const [update] = serviceDb.queries('profiles', 'update');
    expect(update.values).toEqual({ must_change_password: false, password_changed_at: expect.any(String) });
    expect(filterValue(update, 'eq', 'id')).toBe(rosa.id);
    expect(actors.at(-1)).toBe(rosa.id);

    const again = await reset(app);
    expect(again.status).toBe(410);
    expect(again.body.error).toEqual({ code: 'LINK_EXPIRED', message: 'This link has expired or was already used. Ask for a new one.' });
  });

  it('does not use up the link while the password breaks the rules', async () => {
    const recovery = { [TOKEN]: rosa.id };
    const { app } = buildWithMailer({ recovery });
    const res = await reset(app, { password: 'short1' });
    expect(res.status).toBe(400);
    expect(res.body.error.details).toEqual([{ field: 'password', message: 'Use at least 10 characters.' }]);
    expect(recovery).toEqual({ [TOKEN]: rosa.id });
  });

  it('is refused for an account that was turned off', async () => {
    const { app, serviceDb } = buildWithMailer({ recovery: { [TOKEN]: former.id } });
    const res = await reset(app);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACCOUNT_INACTIVE');
    expect(serviceDb.authCalls).toHaveLength(0);
  });

  it('refuses a link that was cut off', async () => {
    const { app } = buildWithMailer();
    const res = await reset(app, { token: 'abc' });
    expect(res.status).toBe(400);
    expect(res.body.error.details[0]).toEqual({ field: 'token', message: 'This link is not complete.' });
  });

  it('is limited, so nobody can guess links', async () => {
    const { app } = buildWithMailer({ rateLimits: { password: 2 } });
    await reset(app);
    await reset(app);
    const res = await reset(app);
    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe('RATE_LIMITED');
  });
});
