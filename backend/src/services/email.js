const RESEND_URL = 'https://api.resend.com/emails';
const TIMEOUT_MS = 15_000;

// Resend's explanations can name people's addresses, which do not belong in the log.
const withoutAddresses = (text) => text.replace(/[^\s@()<>"']+@[^\s@()<>"']+/g, '[email address]');

/**
 * Sends email through Resend (https://resend.com). `ready` is false until
 * RESEND_API_KEY is set; callers check it before they promise anyone an email.
 */
export function createMailer({ email }, request = fetch) {
  async function send({ to, subject, text, html }) {
    const response = await request(RESEND_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${email.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: email.from, to: [to], subject, text, html }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.ok) return;
    const { name, message } = await response.json().catch(() => ({}));
    throw new Error(`Resend did not accept the email (${[response.status, name].filter(Boolean).join(' ')}). ${withoutAddresses(message ?? '')}`.trim());
  }

  return { ready: Boolean(email.apiKey), send };
}
