import { AppError } from '../lib/errors.js';

/**
 * Validates request parts with zod schemas and stores the parsed values in
 * req.valid.{params,query,body}. (Express 5 makes req.query read-only.)
 */
export function validate(schemas) {
  return (req, _res, next) => {
    req.valid ??= {};
    for (const part of ['params', 'query', 'body']) {
      const schema = schemas[part];
      if (!schema) continue;
      const result = schema.safeParse(req[part] ?? {});
      if (!result.success) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'Some details need attention.',
          result.error.issues.map((issue) => ({
            field: issue.path.join('.') || part,
            message: issue.message,
          })),
        );
      }
      req.valid[part] = result.data;
    }
    next();
  };
}
