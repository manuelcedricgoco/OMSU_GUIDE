import { allRows, unwrap } from '../../lib/http.js';
import { readDocumentText } from '../documentText.js';
import { AiError } from '../gemini.js';
import { buildKnowledge, loadPublicInformation } from './knowledge.js';

const MAX_AGE_MS = 10 * 60_000;
const ROWS_AT_ONCE = 100;
const EMBEDDINGS_AT_ONCE = 50;

const groups = (items, size) => Array.from({ length: Math.ceil(items.length / size) }, (_, n) => items.slice(n * size, (n + 1) * size));

const toRow = (piece) => ({
  source_key: piece.key,
  source_type: piece.type,
  title: piece.title,
  url: piece.url,
  content: piece.content,
  is_sample: piece.sample,
  content_hash: piece.hash,
});

/** What an embedding is made from. */
const asDocument = (piece) => `title: ${piece.title} | text: ${piece.content}`;
const asQuestion = (question) => `task: search result | query: ${question}`;

/**
 * Keeps what the assistant knows the same as what the site shows, and looks
 * things up in it. It reads the site's information again after staff change
 * something, and every ten minutes otherwise.
 */
export function createKnowledge({ services, ai, config, logger }) {
  let known = null; // { pieces, byKey, aiEnabled }
  let readAt = 0;
  let outdated = true;
  let reading = null;
  let improving = null;

  const db = () => services.serviceAs(null);

  async function savedTexts(documents) {
    if (documents.length === 0) return new Map();
    const rows = unwrap(
      await db()
        .from('document_texts')
        .select('document_id, content')
        .in('document_id', documents.map((document) => document.id)),
    );
    return new Map(rows.map((row) => [row.document_id, row.content]));
  }

  /** Writes what changed to the database, where it can be looked up. */
  async function save(pieces) {
    const saved = await allRows(() => db().from('knowledge_chunks').select('source_key, content_hash').order('source_key'));
    const hashes = new Map(saved.map((row) => [row.source_key, row.content_hash]));
    const changed = pieces.filter((piece) => hashes.get(piece.key) !== piece.hash);
    const keys = new Set(pieces.map((piece) => piece.key));
    const gone = saved.map((row) => row.source_key).filter((key) => !keys.has(key));

    for (const group of groups(changed, ROWS_AT_ONCE)) {
      unwrap(await db().from('knowledge_chunks').upsert(group.map((piece) => ({ ...toRow(piece), embedding: null, embedding_model: null }))));
    }
    for (const group of groups(gone, ROWS_AT_ONCE)) unwrap(await db().from('knowledge_chunks').delete().in('source_key', group));
  }

  async function read() {
    outdated = false;
    try {
      const info = await loadPublicInformation(services.publicDb);
      const texts = await savedTexts(info.documents);
      const pieces = buildKnowledge({ ...info, texts });
      await save(pieces);
      known = { pieces, byKey: new Map(pieces.map((piece) => [piece.key, piece])), aiEnabled: Boolean(info.site.assistant_enabled) };
      readAt = Date.now();
      if (known.aiEnabled && ai.ready) improve(info.documents.filter((document) => !texts.has(document.id)));
      return known;
    } catch (error) {
      outdated = true;
      throw error;
    }
  }

  // ------------------------------------------------ with AI, after visitors got their answer

  async function readDocument(document) {
    const file = await db().storage.from(config.storageBucket).download(document.file_path);
    if (file.error) throw file.error;
    const text = await readDocumentText({
      buffer: Buffer.from(await file.data.arrayBuffer()),
      mimeType: document.mime_type,
      ai,
      models: config.ai.documentModels,
    });
    if (!text) return;
    unwrap(await db().from('document_texts').upsert({ document_id: document.id, content: text.content, method: text.method }));
    outdated = true;
  }

  async function embedPieces() {
    const model = config.ai.embeddingModel;
    const rows = await allRows(() =>
      db().from('knowledge_chunks').select('source_key').or(`embedding.is.null,embedding_model.neq."${model}"`).order('source_key'),
    );
    const pieces = rows.map((row) => known.byKey.get(row.source_key)).filter(Boolean);
    for (const group of groups(pieces, EMBEDDINGS_AT_ONCE)) {
      const embeddings = await ai.embed(group.map(asDocument));
      unwrap(
        await db()
          .from('knowledge_chunks')
          .upsert(group.map((piece, n) => ({ ...toRow(piece), embedding: JSON.stringify(embeddings[n]), embedding_model: model }))),
      );
    }
  }

  function improve(unreadDocuments) {
    improving ??= (async () => {
      for (const document of unreadDocuments) {
        // One file that cannot be read must not keep the others out.
        await readDocument(document).catch((error) => logger?.warn({ err: error, document: document.id }, 'The assistant could not read a document.'));
      }
      await embedPieces();
    })()
      .catch((error) => logger?.warn({ err: error }, 'The assistant could not finish preparing what it knows.'))
      .finally(() => {
        improving = null;
      });
  }

  // -----------------------------------------------------------------------------

  return {
    /** What the assistant knows now: { pieces, byKey, aiEnabled }. */
    async latest() {
      if (!outdated && Date.now() - readAt > MAX_AGE_MS && known) {
        // Nothing is known to have changed, so nobody waits for this.
        reading ??= read().finally(() => {
          reading = null;
        });
        reading.catch((error) => logger?.warn({ err: error }, 'The assistant could not read the site’s information again.'));
        return known;
      }
      if (!outdated && known) return known;
      reading ??= read().finally(() => {
        reading = null;
      });
      return reading;
    },

    /** The keys of the pieces closest to a question, best first. With `byMeaning`, AI helps to find them. */
    async find(question, words, { byMeaning = false, limit = 12 } = {}) {
      let embedding = null;
      if (byMeaning) {
        try {
          [embedding] = await ai.embed([asQuestion(question)]);
        } catch (error) {
          if (!(error instanceof AiError)) throw error;
          logger?.warn({ err: error }, 'The assistant looked something up by its words only.');
        }
      }
      if (!words && !embedding) return [];
      const rows = unwrap(
        await db().rpc('match_knowledge', { p_words: words, p_embedding: embedding && JSON.stringify(embedding), p_limit: limit }),
      );
      return (rows ?? []).map((row) => row.source_key);
    },

    /** Staff changed something: read the site's information again before the next answer. */
    refresh() {
      outdated = true;
    },
  };
}
