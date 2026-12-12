const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/models';

/** The size of the embeddings kept in the database (knowledge_chunks.embedding). */
export const EMBEDDING_SIZE = 768;

/**
 * Gemini could not answer. `busy` means that it may work later: the free limit
 * was reached, or Google has a problem of its own.
 */
export class AiError extends Error {
  constructor(message, { busy = false, status = null, cause } = {}) {
    super(message, { cause });
    this.name = 'AiError';
    this.busy = busy;
    this.status = status;
  }
}

/** The JSON that Gemini wrote, or an error when it stopped early. */
function writtenJson(response, model) {
  const candidate = response.candidates?.[0];
  const text = (candidate?.content?.parts ?? [])
    .filter((part) => !part.thought && typeof part.text === 'string')
    .map((part) => part.text)
    .join('');
  const stopped = candidate?.finishReason ?? response.promptFeedback?.blockReason ?? 'no answer';
  if (stopped !== 'STOP') throw new AiError(`Gemini did not finish its answer (${model}, ${stopped}).`, { busy: true });
  try {
    return JSON.parse(text);
  } catch (cause) {
    throw new AiError(`Gemini did not answer in the form it was asked for (${model}).`, { busy: true, cause });
  }
}

/**
 * Google's Gemini (https://ai.google.dev), on its free plan. `ready` is false
 * until GEMINI_API_KEY is set; callers check it first.
 */
export function createAi({ ai }, request = fetch) {
  async function call(model, method, body, timeout) {
    let response;
    try {
      response = await request(`${GEMINI_URL}/${model}:${method}`, {
        method: 'POST',
        headers: { 'x-goog-api-key': ai.apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeout),
      });
    } catch (cause) {
      throw new AiError(`Gemini did not answer (${model}).`, { busy: true, cause });
    }
    const json = await response.json().catch(() => ({}));
    if (response.ok) return json;
    const reason = [response.status, json.error?.status].filter(Boolean).join(' ');
    throw new AiError(`Gemini did not accept the request (${model}, ${reason}). ${json.error?.message ?? ''}`.trim(), {
      busy: response.status === 429 || response.status >= 500,
      status: response.status,
    });
  }

  /**
   * Asks for JSON that fits `schema`. Every model has its own free limit, so
   * when one cannot answer, the next one in `models` is asked.
   */
  async function generate({ models, system, parts, schema, maxTokens = 4096, timeout = 30_000 }) {
    let failure;
    for (const model of models) {
      try {
        const response = await call(
          model,
          'generateContent',
          {
            systemInstruction: { parts: [{ text: system }] },
            contents: [{ role: 'user', parts }],
            generationConfig: { responseMimeType: 'application/json', responseJsonSchema: schema, maxOutputTokens: maxTokens },
          },
          timeout,
        );
        return writtenJson(response, model);
      } catch (error) {
        // 404: Google has retired this model. Another one may still be there.
        if (!(error instanceof AiError) || !(error.busy || error.status === 404)) throw error;
        failure = error;
      }
    }
    throw failure;
  }

  /** The meaning of each text as a list of numbers; texts about the same thing get similar ones. */
  async function embed(texts) {
    const model = ai.embeddingModel;
    const { embeddings } = await call(
      model,
      'batchEmbedContents',
      {
        requests: texts.map((text) => ({
          model: `models/${model}`,
          content: { parts: [{ text }] },
          output_dimensionality: EMBEDDING_SIZE,
        })),
      },
      30_000,
    );
    if (embeddings?.length !== texts.length || embeddings.some(({ values }) => values?.length !== EMBEDDING_SIZE)) {
      throw new AiError(`Gemini did not answer in the form it was asked for (${model}).`, { busy: true });
    }
    return embeddings.map(({ values }) => values);
  }

  return { ready: Boolean(ai.apiKey), generate, embed };
}
