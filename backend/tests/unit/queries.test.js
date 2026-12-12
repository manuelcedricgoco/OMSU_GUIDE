import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const src = fileURLToPath(new URL('../../src/', import.meta.url));

describe('database queries', () => {
  // Many tables are linked in more than one way: a profile belongs to a
  // department, and also created and last edited departments. The database
  // refuses a join that does not say which link it means ("department:departments!department_id(...)").
  // The stand-in database used by these tests cannot notice, so check the text.
  it('say which column links every joined table', () => {
    const joins = readdirSync(src, { recursive: true })
      .filter((file) => file.endsWith('.js'))
      .flatMap((file) => [...readFileSync(`${src}/${file}`, 'utf8').matchAll(/\b[a-z_]+:[a-z_]+(![a-z_]+)?\(/g)].map((match) => `${file}: ${match[0]}`));
    expect(joins.length).toBeGreaterThan(20);
    expect(joins.filter((join) => !join.includes('!'))).toEqual([]);
  });
});
