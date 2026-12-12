import pino from 'pino';
import { createApp } from '../../src/app.js';
import { loadConfig } from '../../src/config/env.js';

const FILTERS = ['eq', 'neq', 'in', 'is', 'ilike', 'or', 'gte', 'lte', 'gt', 'lt', 'not', 'contains', 'match', 'filter'];

/**
 * A stand-in for the Supabase client. Every query is recorded; handlers
 * registered with on(table, fn) answer them: fn(query) → { data, error, count }.
 */
export function createFakeSupabase() {
  const handlers = new Map();
  const rpcHandlers = new Map();
  const authHandlers = {};
  const calls = [];
  const rpcCalls = [];
  const storageCalls = [];
  const authCalls = [];

  function respond(query) {
    const handler = handlers.get(query.table);
    const fallback = { data: query.op === 'select' ? [] : null };
    const result = { data: null, error: null, count: null, ...(handler ? handler(query) : fallback) };
    if ((query.single || query.maybeSingle) && Array.isArray(result.data)) result.data = result.data[0] ?? null;
    if (query.single && result.data === null && !result.error) {
      result.error = { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' };
    }
    if (!(query.single || query.maybeSingle) && query.returning && result.data === null && !result.error) result.data = [];
    return result;
  }

  function from(table) {
    const query = { table, op: 'select', columns: null, values: null, filters: [], orders: [], options: {} };
    calls.push(query);
    const builder = {
      select(columns, options) {
        if (query.op === 'select') {
          query.columns = columns;
          query.options = options ?? {};
        } else {
          query.returning = columns ?? '*';
        }
        return builder;
      },
      insert(values) {
        query.op = 'insert';
        query.values = values;
        return builder;
      },
      update(values) {
        query.op = 'update';
        query.values = values;
        return builder;
      },
      upsert(values) {
        query.op = 'upsert';
        query.values = values;
        return builder;
      },
      delete() {
        query.op = 'delete';
        return builder;
      },
      single() {
        query.single = true;
        return builder;
      },
      maybeSingle() {
        query.maybeSingle = true;
        return builder;
      },
      order(column, options) {
        query.orders.push([column, options ?? {}]);
        return builder;
      },
      range(start, end) {
        query.range = [start, end];
        return builder;
      },
      limit(count) {
        query.limit = count;
        return builder;
      },
      then(resolve, reject) {
        return Promise.resolve()
          .then(() => respond(query))
          .then(resolve, reject);
      },
    };
    for (const name of FILTERS) {
      builder[name] = (...args) => {
        query.filters.push([name, ...args]);
        return builder;
      };
    }
    return builder;
  }

  const client = {
    from,
    async rpc(name, params) {
      rpcCalls.push({ name, params });
      const handler = rpcHandlers.get(name);
      return { data: null, error: null, ...(handler ? handler(params) : {}) };
    },
    storage: {
      from(bucket) {
        const record = (op, extra) => {
          storageCalls.push({ op, bucket, ...extra });
          return authHandlers[`storage.${op}`]?.(extra) ?? null;
        };
        return {
          async upload(path, body, options) {
            return record('upload', { path, size: body.length, options }) ?? { data: { path }, error: null };
          },
          async download(path) {
            return record('download', { path }) ?? { data: new Blob(['']), error: null };
          },
          async remove(paths) {
            return record('remove', { paths }) ?? { data: [], error: null };
          },
          async createSignedUrl(path, expiresIn, options) {
            return (
              record('createSignedUrl', { path, expiresIn, options }) ?? {
                data: { signedUrl: `https://storage.test/${path}?expires=${expiresIn}` },
                error: null,
              }
            );
          },
        };
      },
    },
    auth: {
      admin: {
        async createUser(attributes) {
          authCalls.push({ op: 'createUser', attributes });
          return authHandlers.createUser?.(attributes) ?? { data: { user: { id: crypto.randomUUID() } }, error: null };
        },
        async updateUserById(id, attributes) {
          authCalls.push({ op: 'updateUserById', id, attributes });
          return authHandlers.updateUserById?.(id, attributes) ?? { data: { user: { id } }, error: null };
        },
        async generateLink(params) {
          authCalls.push({ op: 'generateLink', params });
          return (
            authHandlers.generateLink?.(params) ?? {
              data: { properties: { hashed_token: 'one-time-token-for-tests-00' }, user: {} },
              error: null,
            }
          );
        },
        async deleteUser(id) {
          authCalls.push({ op: 'deleteUser', id });
          return { data: null, error: null };
        },
      },
    },
  };

  return {
    client,
    calls,
    rpcCalls,
    storageCalls,
    authCalls,
    on(table, handler) {
      handlers.set(table, handler);
      return this;
    },
    onRpc(name, handler) {
      rpcHandlers.set(name, handler);
      return this;
    },
    onAuth(name, handler) {
      authHandlers[name] = handler;
      return this;
    },
    /** Recorded queries on a table, optionally of one operation. */
    queries(table, op) {
      return calls.filter((query) => query.table === table && (!op || query.op === op));
    },
  };
}

/** The value of the first filter of a kind on a column, e.g. filterValue(q, 'eq', 'id'). */
export function filterValue(query, kind, column) {
  return query.filters.find(([name, target]) => name === kind && target === column)?.[2];
}

/** The rows one request would return: Supabase stops at 1,000, however many match. */
export function upTo1000(rows, { range: [from, to] = [0, Infinity] }) {
  return rows.slice(from, Math.min(to + 1, from + 1000));
}

export const ENV = {
  NODE_ENV: 'test',
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test_key_000000',
  SUPABASE_SECRET_KEY: 'sb_secret_test_key_0000000000',
  CORS_ORIGINS: 'http://localhost:5173,https://omsu-guide-*.vercel.app',
  LOG_LEVEL: 'silent',
};

/**
 * An app wired to fakes. `staff` maps access tokens to profiles; the profile
 * lookup made by the sign-in check is answered from it automatically.
 * `recovery` maps "forgot password" tokens to account ids; each works once.
 */
export function buildTestApp({
  staff = {},
  env = {},
  rateLimits,
  profilesHandler,
  recovery = {},
  mailer = { ready: true, send: async () => {} },
  ai,
  logger = pino({ level: 'silent' }),
} = {}) {
  const publicDb = createFakeSupabase();
  const serviceDb = createFakeSupabase();
  const config = loadConfig({ ...ENV, ...env });
  const actors = [];

  const profiles = new Map(Object.values(staff).map((profile) => [profile.id, profile]));
  serviceDb.on('profiles', (query) => {
    const custom = profilesHandler?.(query);
    if (custom) return custom;
    if (query.op === 'select' && query.maybeSingle) {
      const email = filterValue(query, 'eq', 'email');
      const found = email ? [...profiles.values()].find((profile) => profile.email === email) : profiles.get(filterValue(query, 'eq', 'id'));
      return { data: found ?? null };
    }
    return { data: query.op === 'select' ? [...profiles.values()] : null };
  });

  const services = {
    publicDb: publicDb.client,
    serviceAs(actorId) {
      actors.push(actorId);
      return serviceDb.client;
    },
    hasServiceKey: () => Boolean(config.supabase.secretKey),
    async verifyAccessToken(token) {
      const profile = staff[token];
      return profile ? { id: profile.id } : null;
    },
    async verifyRecoveryToken(token) {
      const accountId = recovery[token] ?? null;
      delete recovery[token];
      return accountId;
    },
  };

  const app = createApp({ config, services, mailer, ai, logger, rateLimits });
  return { app, publicDb, serviceDb, actors, config };
}

export const DEPARTMENT_A = '11111111-1111-4111-8111-111111111111';
export const DEPARTMENT_B = '22222222-2222-4222-8222-222222222222';

export function staffProfile(overrides) {
  return {
    id: crypto.randomUUID(),
    full_name: 'Test Staff',
    email: 'staff@example.edu',
    role: 'content_admin',
    department_id: null,
    is_active: true,
    must_change_password: false,
    department: null,
    ...overrides,
  };
}
