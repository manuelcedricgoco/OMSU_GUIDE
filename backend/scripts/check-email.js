// Sends one test email with the settings in backend/.env:
//   npm run check:email -- someone@example.com
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../src/config/env.js';
import { createMailer } from '../src/services/email.js';

process.loadEnvFile(fileURLToPath(new URL('../.env', import.meta.url)));

const to = process.argv[2];
const config = loadConfig();
const mailer = createMailer(config);

if (!to) {
  console.error('Say where to send it: npm run check:email -- someone@example.com');
  process.exit(1);
}
if (!mailer.ready) {
  console.error('RESEND_API_KEY is empty in backend/.env. Get a key at https://resend.com/api-keys');
  process.exit(1);
}

try {
  await mailer.send({
    to,
    subject: 'Test email from OMSU-GUIDE',
    text: 'Emails from OMSU-GUIDE work.',
    html: '<p>Emails from OMSU-GUIDE work.</p>',
  });
  console.log(`Sent from ${config.email.from}. Look in the inbox and the spam folder.`);
  console.log(`Links in password emails lead to ${config.webUrl}`);
} catch (error) {
  console.error(error.message);
  if (/own email address|verify a domain/i.test(error.message)) {
    console.error('To reach other people, verify a domain at https://resend.com/domains, then use an address on it as EMAIL_FROM.');
  }
  process.exit(1);
}
