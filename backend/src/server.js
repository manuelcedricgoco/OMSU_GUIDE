import { fileURLToPath } from 'node:url';
import pino from 'pino';
import { createApp } from './app.js';
import { loadConfig } from './config/env.js';
import { createSupabaseServices } from './config/supabase.js';
import { createMailer } from './services/email.js';
import { createAi } from './services/gemini.js';

// Local development reads backend/.env; hosted environments set real variables.
try {
  process.loadEnvFile(fileURLToPath(new URL('../.env', import.meta.url)));
} catch {
  // No .env file: rely on the environment.
}

const config = loadConfig();
const logger = pino({ level: config.logLevel });

const app = createApp({ config, services: createSupabaseServices(config), mailer: createMailer(config), ai: createAi(config), logger });

const server = app.listen(config.port, () => {
  logger.info({ port: config.port, staffFeatures: Boolean(config.supabase.secretKey) }, 'OMSU-GUIDE API listening');
  if (!config.supabase.secretKey) {
    logger.warn('SUPABASE_SECRET_KEY is not set: public pages work, but staff sign-in, feedback and document downloads are disabled.');
  }
  if (!config.email.apiKey) logger.warn('RESEND_API_KEY is not set: staff cannot use "Forgot your password?".');
  if (!config.ai.apiKey) logger.warn('GEMINI_API_KEY is not set: the assistant answers with search results only.');
});

function shutdown(signal) {
  logger.info({ signal }, 'Shutting down');
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
