import { Router } from 'express';
import { send, unwrap } from '../../lib/http.js';
import { ROLES } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { idParams, uuid } from '../../validators/common.js';
import {
  interestCategoryCreate,
  interestCategoryUpdate,
  optionCreate,
  optionUpdate,
  optionWeightsBody,
  programCategoriesBody,
  questionCreate,
  questionUpdate,
} from '../../validators/site.js';
import { crudRouter } from './content.js';
import { contentAdminOnly, loadOne } from './helpers.js';

const ascending = { ascending: true };
const writers = [ROLES.CONTENT_ADMIN];

/**
 * Interest assessment set-up (MOD-006): categories, questions, answer options,
 * and how strongly each option and program relates to each category.
 */
export function assessmentRoutes() {
  const router = Router();

  router.get('/', async (req, res) => {
    const [categories, questions, options, weights, programs, programCategories] = await Promise.all([
      req.db.from('interest_categories').select('*').order('display_order').order('name'),
      req.db.from('assessment_questions').select('*').order('display_order'),
      req.db.from('assessment_options').select('*').order('display_order'),
      req.db.from('assessment_option_weights').select('option_id, category_id, weight'),
      req.db.from('programs').select('id, program_code, program_name, status').order('program_name'),
      req.db.from('program_interest_categories').select('program_id, category_id, weight'),
    ]);
    const optionRows = unwrap(options);
    const weightRows = unwrap(weights);
    const programCategoryRows = unwrap(programCategories);
    send(res, {
      categories: unwrap(categories),
      questions: unwrap(questions).map((question) => ({
        ...question,
        options: optionRows
          .filter((option) => option.question_id === question.id)
          .map((option) => ({ ...option, weights: weightRows.filter((weight) => weight.option_id === option.id) })),
      })),
      programs: unwrap(programs).map((program) => ({
        ...program,
        categories: programCategoryRows.filter((row) => row.program_id === program.id),
      })),
    });
  });

  // Replace-all updates of the category weights. The scoring reads them as a set.
  router.put('/options/:id/weights', contentAdminOnly, validate({ params: idParams, body: optionWeightsBody }), async (req, res) => {
    const option = await loadOne(req.db, 'assessment_options', 'id', req.valid.params.id, 'Answer option');
    unwrap(await req.db.from('assessment_option_weights').delete().eq('option_id', option.id));
    const rows = req.valid.body.weights.map((item) => ({ option_id: option.id, ...item }));
    if (rows.length) unwrap(await req.db.from('assessment_option_weights').insert(rows));
    send(res, unwrap(await req.db.from('assessment_option_weights').select('option_id, category_id, weight').eq('option_id', option.id)));
  });

  router.put('/programs/:id/categories', contentAdminOnly, validate({ params: idParams, body: programCategoriesBody }), async (req, res) => {
    const program = await loadOne(req.db, 'programs', 'id', req.valid.params.id, 'Program');
    unwrap(await req.db.from('program_interest_categories').delete().eq('program_id', program.id));
    const rows = req.valid.body.categories.map((item) => ({ program_id: program.id, ...item }));
    if (rows.length) unwrap(await req.db.from('program_interest_categories').insert(rows));
    send(res, unwrap(await req.db.from('program_interest_categories').select('program_id, category_id, weight').eq('program_id', program.id)));
  });

  router.use(
    '/categories',
    crudRouter({
      table: 'interest_categories',
      what: 'Interest category',
      createSchema: interestCategoryCreate,
      updateSchema: interestCategoryUpdate,
      order: [
        ['display_order', ascending],
        ['name', ascending],
      ],
      writers,
    }),
  );
  router.use(
    '/questions',
    crudRouter({
      table: 'assessment_questions',
      what: 'Question',
      createSchema: questionCreate,
      updateSchema: questionUpdate,
      order: [['display_order', ascending]],
      writers,
    }),
  );
  router.use(
    '/options',
    crudRouter({
      table: 'assessment_options',
      what: 'Answer option',
      createSchema: optionCreate,
      updateSchema: optionUpdate,
      filters: { question_id: uuid.optional() },
      order: [['display_order', ascending]],
      writers,
    }),
  );

  return router;
}
