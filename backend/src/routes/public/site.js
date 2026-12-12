import { Router } from 'express';
import { z } from 'zod';
import { AppError, unavailable } from '../../lib/errors.js';
import { send, unwrap, unwrapOne } from '../../lib/http.js';
import { validate } from '../../middleware/validate.js';
import { ASSESSMENT_NOTE, scoreAssessment } from '../../services/assessment.js';
import { booleanQuery, idParams } from '../../validators/common.js';
import { announcementQuery, assessmentBody, faqQuery, feedbackBody, searchQuery } from '../../validators/public.js';
import { PROGRAM_CARD, withProgramPaths } from './catalog.js';

const SITE_COLUMNS =
  'platform_name, university_name, campus_name, tagline, disclaimer, contact_email, contact_number, address, website_url, facebook_url, assistant_enabled, updated_at';
const ANNOUNCEMENT_COLUMNS = 'id, title, content, category, start_date, expiry_date, is_sample';
const OFFICE_COLUMNS =
  'id, name, office_type, description, location, contact_email, contact_number, office_hours, services, display_order, is_sample, ' +
  'department:departments!department_id(id, code, name)';

function countOf(result) {
  if (result.error) unwrap(result);
  return result.count ?? 0;
}

export function siteRoutes({ db, services, assistant, config, limits }) {
  const router = Router();

  router.get('/site', async (_req, res) => {
    const [settings, sample] = await Promise.all([
      db.from('site_settings').select(SITE_COLUMNS).eq('id', 1).maybeSingle(),
      db.rpc('site_has_sample_data'),
    ]);
    const { assistant_enabled: _enabled, ...site } = unwrap(settings) ?? {};
    send(res, {
      ...site,
      has_sample_data: Boolean(unwrap(sample)),
      ai_answers: assistant.aiAvailable({ assistant_enabled: _enabled }),
    });
  });

  router.get('/home', async (_req, res) => {
    const [programs, announcements, departments, subjects, careers] = await Promise.all([
      db.from('programs').select(PROGRAM_CARD).order('program_name'),
      db.from('announcements').select(ANNOUNCEMENT_COLUMNS).order('start_date', { ascending: false }).limit(3),
      db.from('departments').select('id, code, name').order('name'),
      db.from('subjects').select('id', { count: 'exact', head: true }),
      db.from('career_pathways').select('id', { count: 'exact', head: true }),
    ]);
    const programList = await withProgramPaths(db, unwrap(programs));
    const departmentList = unwrap(departments);
    send(res, {
      programs: programList,
      announcements: unwrap(announcements),
      departments: departmentList,
      stats: {
        programs: programList.length,
        departments: departmentList.length,
        subjects: countOf(subjects),
        careers: countOf(careers),
      },
    });
  });

  router.get('/search', limits.search, validate({ query: searchQuery }), async (req, res) => {
    const results = unwrap(await db.rpc('search_public', { p_query: req.valid.query.q, p_limit: 30 }));
    send(res, results ?? [], { query: req.valid.query.q, total: results?.length ?? 0 });
  });

  // ------------------------------------------------------------ information hub
  router.get('/announcements', validate({ query: announcementQuery }), async (req, res) => {
    let query = db.from('announcements').select(ANNOUNCEMENT_COLUMNS).order('start_date', { ascending: false });
    if (req.valid.query.category) query = query.eq('category', req.valid.query.category);
    send(res, unwrap(await query));
  });

  router.get('/glossary', async (_req, res) => {
    send(res, unwrap(await db.from('glossary_terms').select('id, term, definition, related_terms, is_sample').order('term')));
  });

  router.get('/faqs', validate({ query: faqQuery }), async (req, res) => {
    let query = db.from('faqs').select('id, question, answer, category, display_order, is_sample').order('category').order('display_order');
    if (req.valid.query.category) query = query.eq('category', req.valid.query.category);
    send(res, unwrap(await query));
  });

  router.get('/links', async (_req, res) => {
    send(
      res,
      unwrap(await db.from('external_links').select('id, label, url, description, category, display_order, is_sample').order('display_order').order('label')),
    );
  });

  router.get('/directory', async (_req, res) => {
    const [offices, departments] = await Promise.all([
      db.from('campus_offices').select(OFFICE_COLUMNS).order('display_order').order('name'),
      db.from('departments').select('id, code, name, description, contact_email, contact_number, location, is_sample').order('name'),
    ]);
    send(res, { offices: unwrap(offices), departments: unwrap(departments) });
  });

  router.get(
    '/documents/:id/download',
    validate({ params: idParams, query: z.object({ download: booleanQuery.optional() }) }),
    async (req, res) => {
      // Row Level Security only returns verified, public documents here.
      const document = unwrapOne(
        await db.from('academic_documents').select('id, title, file_path, original_filename, mime_type').eq('id', req.valid.params.id).maybeSingle(),
        'Document',
      );
      if (!services.hasServiceKey()) throw unavailable('Documents cannot be opened right now. Please try again later.');
      const { data, error } = await services
        .serviceAs(null)
        .storage.from(config.storageBucket)
        .createSignedUrl(document.file_path, config.documentUrlTtl, req.valid.query.download ? { download: document.original_filename } : undefined);
      if (error || !data?.signedUrl) {
        const failure = new AppError(502, 'STORAGE_ERROR', 'The document could not be opened. Please try again.');
        failure.cause = error;
        throw failure;
      }
      send(res, {
        url: data.signedUrl,
        expires_in: config.documentUrlTtl,
        filename: document.original_filename,
        mime_type: document.mime_type,
      });
    },
  );

  // -------------------------------------------------------- interest assessment
  router.get('/assessment', async (_req, res) => {
    const [categories, questions] = await Promise.all([
      db.from('interest_categories').select('id, slug, name, description, display_order').order('display_order').order('name'),
      db
        .from('assessment_questions')
        .select('id, prompt, help_text, allow_multiple, max_choices, display_order, options:assessment_options!question_id(id, label, display_order)')
        .order('display_order'),
    ]);
    send(res, {
      categories: unwrap(categories),
      questions: unwrap(questions)
        .filter((question) => question.options?.length)
        .map((question) => ({
          ...question,
          options: [...question.options].sort((a, b) => a.display_order - b.display_order || a.label.localeCompare(b.label)),
        })),
      note: ASSESSMENT_NOTE,
    });
  });

  router.post('/assessment/results', limits.assessment, validate({ body: assessmentBody }), async (req, res) => {
    const [questions, options, optionWeights, categories, programs, programCategories] = await Promise.all([
      db.from('assessment_questions').select('id, prompt, allow_multiple, max_choices'),
      db.from('assessment_options').select('id, question_id'),
      db.from('assessment_option_weights').select('option_id, category_id, weight'),
      db.from('interest_categories').select('id, slug, name, description'),
      db.from('programs').select('id, program_code, program_name, department:departments!department_id(id, code, name)'),
      db.from('program_interest_categories').select('program_id, category_id, weight'),
    ]);
    const result = scoreAssessment(
      {
        questions: unwrap(questions),
        options: unwrap(options),
        optionWeights: unwrap(optionWeights),
        categories: unwrap(categories),
        programs: unwrap(programs),
        programCategories: unwrap(programCategories),
      },
      req.valid.body.answers,
    );
    // Answers are scored in memory only; nothing about the visitor is stored.
    res.set('Cache-Control', 'no-store');
    send(res, result);
  });

  // ------------------------------------------------------------------- feedback
  router.post('/feedback', limits.feedback, validate({ body: feedbackBody }), async (req, res) => {
    const { website, ...feedback } = req.valid.body;
    // Real visitors never see the "website" field; scripts that fill it get a
    // normal-looking reply and nothing is stored.
    if (!website) {
      if (!services.hasServiceKey()) throw unavailable('Reports cannot be sent right now. Please try again later.');
      unwrap(
        await services
          .serviceAs(null)
          .from('feedback')
          .insert({ ...feedback, target_id: feedback.target_id ?? null, email: feedback.email ?? null }),
      );
    }
    send(res, { received: true }, undefined, 201);
  });

  return router;
}
