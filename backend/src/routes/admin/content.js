import { Router } from 'express';
import { z } from 'zod';
import { badRequest } from '../../lib/errors.js';
import { send, unwrap } from '../../lib/http.js';
import { orIlike } from '../../lib/query.js';
import { ROLES, allow } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { booleanQuery, idParams, searchTerm, uuid } from '../../validators/common.js';
import {
  announcementCreate,
  announcementUpdate,
  departmentCreate,
  departmentUpdate,
  faqCreate,
  faqUpdate,
  glossaryCreate,
  glossaryUpdate,
  linkCreate,
  linkUpdate,
  officeCreate,
  officeUpdate,
} from '../../validators/site.js';
import { definedOnly, loadOne } from './helpers.js';

/**
 * List, view, create, edit and delete routes for information-hub content.
 * Every signed-in staff member can read; only `writers` can change.
 */
export function crudRouter({
  table,
  what,
  select = '*',
  createSchema,
  updateSchema,
  searchColumns = [],
  filters = {},
  order,
  writers,
  prepare = (values) => values,
}) {
  const router = Router();
  const canWrite = allow(...writers);
  const listQuery = z.object({ q: searchTerm.optional(), ...filters });

  router.get('/', validate({ query: listQuery }), async (req, res) => {
    const { q, ...equals } = req.valid.query;
    let query = req.db.from(table).select(select);
    for (const [column, value] of Object.entries(equals)) {
      if (value !== undefined) query = query.eq(column, value);
    }
    if (q && searchColumns.length) query = query.or(orIlike(searchColumns, q));
    for (const [column, options] of order) query = query.order(column, options);
    send(res, unwrap(await query));
  });

  router.get('/:id', validate({ params: idParams }), async (req, res) => {
    send(res, await loadOne(req.db, table, select, req.valid.params.id, what));
  });

  router.post('/', canWrite, validate({ body: createSchema }), async (req, res) => {
    const values = prepare(definedOnly(req.valid.body), null, req.staff);
    const created = unwrap(
      await req.db
        .from(table)
        .insert({ ...values, created_by: req.staff.id, updated_by: req.staff.id })
        .select(select)
        .single(),
    );
    send(res, created, undefined, 201);
  });

  router.patch('/:id', canWrite, validate({ params: idParams, body: updateSchema }), async (req, res) => {
    const changes = definedOnly(req.valid.body);
    if (Object.keys(changes).length === 0) throw badRequest('Send at least one field to change.');
    const existing = await loadOne(req.db, table, '*', req.valid.params.id, what);
    const updated = unwrap(
      await req.db
        .from(table)
        .update({ ...prepare(changes, existing, req.staff), updated_by: req.staff.id })
        .eq('id', existing.id)
        .select(select)
        .single(),
    );
    send(res, updated);
  });

  router.delete('/:id', canWrite, validate({ params: idParams }), async (req, res) => {
    const existing = await loadOne(req.db, table, 'id', req.valid.params.id, what);
    unwrap(await req.db.from(table).delete().eq('id', existing.id));
    res.status(204).end();
  });

  return router;
}

const ascending = { ascending: true };
const contentAdmins = [ROLES.CONTENT_ADMIN];

export const contentRouters = {
  // Departments shape staff accounts as well as content, so both
  // administrator roles can maintain them.
  departments: () =>
    crudRouter({
      table: 'departments',
      what: 'Department',
      createSchema: departmentCreate,
      updateSchema: departmentUpdate,
      searchColumns: ['name', 'code'],
      filters: { is_active: booleanQuery.optional() },
      order: [['name', ascending]],
      writers: [ROLES.CONTENT_ADMIN, ROLES.SYSTEM_ADMIN],
    }),

  announcements: () =>
    crudRouter({
      table: 'announcements',
      what: 'Announcement',
      createSchema: announcementCreate,
      updateSchema: announcementUpdate,
      searchColumns: ['title', 'content'],
      filters: {
        status: z.enum(['draft', 'published', 'archived']).optional(),
        category: z.enum(['admission', 'enrollment', 'academic', 'scholarship', 'event', 'general']).optional(),
      },
      order: [['start_date', { ascending: false }]],
      writers: contentAdmins,
      prepare(values, existing, staff) {
        if (values.status === 'published' && existing?.status !== 'published') {
          return { ...values, published_at: new Date().toISOString(), published_by: staff.id };
        }
        return values;
      },
    }),

  faqs: () =>
    crudRouter({
      table: 'faqs',
      what: 'Question',
      createSchema: faqCreate,
      updateSchema: faqUpdate,
      searchColumns: ['question', 'answer'],
      filters: {
        category: z.enum(['general', 'admission', 'programs', 'curriculum', 'enrollment', 'careers', 'platform']).optional(),
        is_published: booleanQuery.optional(),
      },
      order: [
        ['category', ascending],
        ['display_order', ascending],
      ],
      writers: contentAdmins,
    }),

  glossary: () =>
    crudRouter({
      table: 'glossary_terms',
      what: 'Glossary term',
      createSchema: glossaryCreate,
      updateSchema: glossaryUpdate,
      searchColumns: ['term', 'definition'],
      filters: { is_published: booleanQuery.optional() },
      order: [['term', ascending]],
      writers: contentAdmins,
    }),

  links: () =>
    crudRouter({
      table: 'external_links',
      what: 'Link',
      createSchema: linkCreate,
      updateSchema: linkUpdate,
      searchColumns: ['label', 'url'],
      filters: { is_published: booleanQuery.optional() },
      order: [
        ['display_order', ascending],
        ['label', ascending],
      ],
      writers: contentAdmins,
    }),

  directory: () =>
    crudRouter({
      table: 'campus_offices',
      what: 'Office',
      select: '*, department:departments!department_id(id, code, name)',
      createSchema: officeCreate,
      updateSchema: officeUpdate,
      searchColumns: ['name', 'location'],
      filters: {
        office_type: z.enum(['office', 'facility', 'service']).optional(),
        department_id: uuid.optional(),
        is_published: booleanQuery.optional(),
      },
      order: [
        ['display_order', ascending],
        ['name', ascending],
      ],
      writers: contentAdmins,
    }),
};
