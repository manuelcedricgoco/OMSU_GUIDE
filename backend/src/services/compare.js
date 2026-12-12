import { unitsByCategory } from './curriculum.js';

/**
 * Side-by-side program comparison (MOD-005). Pure function.
 *
 * @param programs active programs with embedded department
 * @param curricula map of program id → { version, entries } for the current published curriculum
 * @param careers published career pathways for these programs
 */
export function buildComparison(programs, curricula, careers) {
  const subjectPrograms = new Map(); // subject id → program codes that include it

  const columns = programs.map((program) => {
    const curriculum = curricula.get(program.id);
    const entries = curriculum?.entries ?? [];
    for (const entry of entries) {
      const list = subjectPrograms.get(entry.subject_id) ?? new Set();
      list.add(program.program_code);
      subjectPrograms.set(entry.subject_id, list);
    }
    const totalUnits =
      Math.round(entries.reduce((sum, entry) => sum + (Number(entry.subject?.units) || 0), 0) * 100) / 100;
    const majors = entries
      .filter((entry) => ['major', 'professional', 'core'].includes(entry.subject_category))
      .sort((a, b) => a.year_level - b.year_level || (a.display_order ?? 0) - (b.display_order ?? 0))
      .slice(0, 6)
      .map((entry) => ({
        subject_id: entry.subject_id,
        subject_code: entry.subject?.subject_code,
        subject_name: entry.subject?.subject_name,
      }));

    return {
      program_id: program.id,
      program_code: program.program_code,
      program_name: program.program_name,
      department: program.department ?? null,
      duration_years: program.duration_years ?? null,
      overview: program.overview ?? null,
      educational_focus: program.educational_focus ?? null,
      skills: program.skills ?? [],
      admission_requirements: program.admission_requirements ?? null,
      careers: careers
        .filter((career) => career.program_id === program.id)
        .map((career) => ({
          id: career.id,
          career_title: career.career_title,
          industry: career.industry ?? null,
          is_regulated: career.is_regulated ?? false,
        })),
      curriculum: curriculum
        ? {
            version_id: curriculum.version.id,
            version_name: curriculum.version.version_name,
            effective_school_year: curriculum.version.effective_school_year,
            total_units: totalUnits,
            subject_count: entries.length,
            year_levels: new Set(entries.map((entry) => entry.year_level)).size,
            has_practicum: entries.some((entry) => entry.subject_category === 'practicum'),
            units_by_category: unitsByCategory(entries),
            sample_major_subjects: majors,
          }
        : null,
    };
  });

  const sharedSubjects = [...subjectPrograms.entries()]
    .filter(([, codes]) => codes.size > 1)
    .map(([subjectId, codes]) => {
      const entry = programs
        .map((program) => curricula.get(program.id)?.entries ?? [])
        .flat()
        .find((item) => item.subject_id === subjectId);
      return {
        subject_id: subjectId,
        subject_code: entry?.subject?.subject_code,
        subject_name: entry?.subject?.subject_name,
        programs: [...codes],
      };
    })
    .sort((a, b) => String(a.subject_code).localeCompare(String(b.subject_code), 'en', { numeric: true }));

  return { programs: columns, shared_subjects: sharedSubjects };
}
