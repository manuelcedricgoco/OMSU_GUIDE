/**
 * Tries the Gemini key and every model in the settings.
 *
 *   npm run check:ai     (uses backend/.env)
 *
 * It asks each model one short question, which counts toward the free limit.
 */
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../src/config/env.js';
import { AiError, createAi } from '../src/services/gemini.js';

try {
  process.loadEnvFile(fileURLToPath(new URL('../.env', import.meta.url)));
} catch {
  // No .env file: rely on the environment.
}
const config = loadConfig();
const ai = createAi(config);

if (!ai.ready) {
  console.error('Add GEMINI_API_KEY to backend/.env first. Get one for free at https://aistudio.google.com/apikey');
  process.exit(1);
}

const ADVICE = {
  400: 'Check that the key was copied completely.',
  403: 'The key was refused. Make a new one at https://aistudio.google.com/apikey',
  404: 'Google does not offer this model. Pick another one at https://ai.google.dev/gemini-api/docs/models',
  429: 'The free limit was reached. See yours at https://aistudio.google.com/rate-limit',
};

async function check(label, run) {
  try {
    await run();
    console.log(`Works: ${label}`);
    return true;
  } catch (error) {
    if (!(error instanceof AiError)) throw error;
    console.log(`Does not work: ${label}. ${error.message} ${ADVICE[error.status] ?? ''}`.trim());
    return false;
  }
}

const results = [];
for (const model of new Set([...config.ai.models, ...config.ai.documentModels])) {
  const uses = [config.ai.models.includes(model) && 'answers', config.ai.documentModels.includes(model) && 'documents'].filter(Boolean);
  results.push(
    await check(`${model} (${uses.join(' and ')})`, () =>
      ai.generate({
        models: [model],
        system: 'Answer in one word.',
        parts: [{ text: 'What color is the sky on a clear day?' }],
        schema: { type: 'object', properties: { answer: { type: 'string' } }, required: ['answer'] },
      }),
    ),
  );
}
results.push(await check(`${config.ai.embeddingModel} (searching by meaning)`, () => ai.embed(['A short test.'])));
process.exitCode = results.every(Boolean) ? 0 : 1;
