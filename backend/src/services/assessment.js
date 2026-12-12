import { AppError } from '../lib/errors.js';

/**
 * Interest assessment scoring (MOD-006). Pure function: answers are scored in
 * memory and never stored (SRS: no sensitive data, guidance only).
 *
 * Every answer option carries weights for interest categories. The person's
 * answers add up to an interest profile. Each program has its own category
 * weights; programs are ranked by how closely the two profiles point in the
 * same direction (cosine similarity), shown as a match percentage.
 */
export const ASSESSMENT_NOTE =
  'These suggestions are based only on the interests you shared. They are a starting point for exploring programs, ' +
  'not a test of ability or an admission decision. Talk to the campus guidance office or the department before deciding.';

function invalid(message) {
  return new AppError(422, 'INVALID_ANSWERS', message);
}

/** Checks the submitted answers against the active questions. */
export function checkAnswers(questions, options, answers) {
  const questionById = new Map(questions.map((question) => [question.id, question]));
  const optionById = new Map(options.map((option) => [option.id, option]));
  const seen = new Set();
  const chosen = [];

  for (const answer of answers) {
    const question = questionById.get(answer.question_id);
    if (!question) throw invalid('One of the answers belongs to a question that is no longer available. Please reload the assessment.');
    if (seen.has(question.id)) throw invalid('Each question can be answered only once.');
    seen.add(question.id);

    const optionIds = [...new Set(answer.option_ids)];
    if (!question.allow_multiple && optionIds.length > 1) {
      throw invalid(`Choose only one answer for "${question.prompt}".`);
    }
    if (question.allow_multiple && question.max_choices && optionIds.length > question.max_choices) {
      throw invalid(`Choose up to ${question.max_choices} answers for "${question.prompt}".`);
    }
    for (const optionId of optionIds) {
      const option = optionById.get(optionId);
      if (!option || option.question_id !== question.id) {
        throw invalid('One of the chosen answers is not available. Please reload the assessment.');
      }
      chosen.push(option.id);
    }
  }
  return chosen;
}

function cosine(a, b, keys) {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (const key of keys) {
    const x = a.get(key) ?? 0;
    const y = b.get(key) ?? 0;
    dot += x * y;
    normA += x * x;
    normB += y * y;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / Math.sqrt(normA * normB);
}

const listNames = (names) =>
  names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

/**
 * @param data.questions active questions
 * @param data.options options of active questions
 * @param data.optionWeights rows of { option_id, category_id, weight }
 * @param data.categories active interest categories
 * @param data.programs active programs: { id, program_code, program_name, department }
 * @param data.programCategories rows of { program_id, category_id, weight }
 * @param answers [{ question_id, option_ids: [] }]
 */
export function scoreAssessment(data, answers, { limit = 5 } = {}) {
  const chosen = checkAnswers(data.questions, data.options, answers);
  const categoryById = new Map(data.categories.map((category) => [category.id, category]));

  const profile = new Map();
  const chosenSet = new Set(chosen);
  for (const row of data.optionWeights) {
    if (!chosenSet.has(row.option_id) || !categoryById.has(row.category_id)) continue;
    profile.set(row.category_id, (profile.get(row.category_id) ?? 0) + row.weight);
  }

  const totalPoints = [...profile.values()].reduce((sum, value) => sum + value, 0);
  const interests = [...profile.entries()]
    .map(([categoryId, points]) => ({
      category_id: categoryId,
      slug: categoryById.get(categoryId).slug,
      name: categoryById.get(categoryId).name,
      description: categoryById.get(categoryId).description ?? null,
      points,
      share: totalPoints ? Math.round((points / totalPoints) * 100) : 0,
    }))
    .sort((a, b) => b.points - a.points || a.name.localeCompare(b.name));

  if (totalPoints === 0) {
    return { interests: [], matches: [], answered: answers.length, note: ASSESSMENT_NOTE };
  }

  const programProfiles = new Map();
  for (const row of data.programCategories) {
    if (!categoryById.has(row.category_id)) continue;
    const weights = programProfiles.get(row.program_id) ?? new Map();
    weights.set(row.category_id, row.weight);
    programProfiles.set(row.program_id, weights);
  }

  const keys = [...categoryById.keys()];
  const matches = data.programs
    .filter((program) => programProfiles.has(program.id))
    .map((program) => {
      const weights = programProfiles.get(program.id);
      const similarity = cosine(profile, weights, keys);
      const shared = [...weights.keys()]
        .filter((categoryId) => (profile.get(categoryId) ?? 0) > 0)
        .sort((a, b) => (profile.get(b) ?? 0) * weights.get(b) - (profile.get(a) ?? 0) * weights.get(a))
        .slice(0, 3)
        .map((categoryId) => categoryById.get(categoryId).name);
      return {
        program_id: program.id,
        program_code: program.program_code,
        program_name: program.program_name,
        department: program.department ?? null,
        match: Math.round(similarity * 100),
        matched_interests: shared,
        reason: shared.length
          ? `Connects with your interest in ${listNames(shared)}.`
          : 'Shares few of the interests you chose, but may still be worth a look.',
      };
    })
    .filter((match) => match.match > 0)
    .sort((a, b) => b.match - a.match || a.program_name.localeCompare(b.program_name))
    .slice(0, limit);

  return { interests, matches, answered: answers.length, note: ASSESSMENT_NOTE };
}
