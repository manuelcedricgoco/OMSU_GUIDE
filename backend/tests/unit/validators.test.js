import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/config/env.js';
import { orIlike } from '../../src/lib/query.js';
import {
  careerCreate,
  curriculumCreate,
  programCreate,
  programUpdate,
  subjectCreate,
} from '../../src/validators/academic.js';
import { compareQuery, feedbackBody, searchQuery } from '../../src/validators/public.js';
import { announcementCreate, linkCreate, userCreate } from '../../src/validators/site.js';
import { ENV } from '../helpers/fakeSupabase.js';

const DEPARTMENT = '11111111-1111-4111-8111-111111111111';

describe('academic validators', () => {
  it('accepts a new program and fills list defaults', () => {
    const result = programCreate.parse({
      department_id: DEPARTMENT,
      program_name: '  Bachelor of Science in Information Technology ',
      program_code: 'BSIT',
    });
    expect(result.program_name).toBe('Bachelor of Science in Information Technology');
    expect(result.objectives).toEqual([]);
    expect(result.skills).toEqual([]);
  });

  it('rejects program codes the database would refuse', () => {
    expect(programCreate.safeParse({ department_id: DEPARTMENT, program_name: 'Test', program_code: '1BSIT' }).success).toBe(false);
    expect(programCreate.safeParse({ department_id: DEPARTMENT, program_name: 'Test', program_code: 'BS IT' }).success).toBe(false);
  });

  it('drops empty and repeated list entries', () => {
    const result = programUpdate.parse({ skills: ['Coding', ' ', 'Coding', 'Teamwork '] });
    expect(result.skills).toEqual(['Coding', 'Teamwork']);
  });

  it('clears optional text with an empty string', () => {
    expect(programUpdate.parse({ overview: '' }).overview).toBeNull();
  });

  it('normalises spacing in subject codes', () => {
    const result = subjectCreate.parse({ subject_code: ' IT   101 ', subject_name: 'Introduction to Computing' });
    expect(result.subject_code).toBe('IT 101');
    expect(result.category).toBe('major');
    expect(result.department_id).toBeNull();
  });

  it('requires a licensing note for regulated careers', () => {
    const base = { program_id: DEPARTMENT, career_title: 'Licensed Teacher', is_regulated: true };
    expect(careerCreate.safeParse(base).success).toBe(false);
    expect(careerCreate.safeParse({ ...base, regulation_note: 'Pass the LET.' }).success).toBe(true);
  });

  it('only accepts consecutive school years', () => {
    const base = { program_id: DEPARTMENT, version_name: 'Curriculum 2026' };
    expect(curriculumCreate.safeParse({ ...base, effective_school_year: '2026-2027' }).success).toBe(true);
    expect(curriculumCreate.safeParse({ ...base, effective_school_year: '2026-2028' }).success).toBe(false);
    expect(curriculumCreate.safeParse({ ...base, effective_school_year: '26-27' }).success).toBe(false);
  });
});

describe('public validators', () => {
  it('needs two or three distinct programs to compare', () => {
    expect(compareQuery.safeParse({ programs: 'BSIT' }).success).toBe(false);
    expect(compareQuery.safeParse({ programs: 'BSIT,BSIT' }).success).toBe(false);
    expect(compareQuery.parse({ programs: 'BSIT, BEEd' }).programs).toEqual(['BSIT', 'BEEd']);
    expect(compareQuery.safeParse({ programs: 'A,B,C,D' }).success).toBe(false);
  });

  it('needs at least two characters to search and strips wildcards', () => {
    expect(searchQuery.safeParse({ q: 'a' }).success).toBe(false);
    expect(searchQuery.parse({ q: ' *net* ' }).q).toBe('net');
  });

  it('validates feedback and lowercases the email', () => {
    expect(feedbackBody.safeParse({ message: 'too short' }).success).toBe(false);
    const result = feedbackBody.parse({ message: 'The units of IT 101 look wrong.', email: 'Student@Example.COM' });
    expect(result.email).toBe('student@example.com');
    expect(result.target_type).toBe('page');
  });
});

describe('site validators', () => {
  it('only accepts https links', () => {
    expect(linkCreate.safeParse({ label: 'OMSC', url: 'http://example.edu' }).success).toBe(false);
    expect(linkCreate.safeParse({ label: 'OMSC', url: 'https://example.edu' }).success).toBe(true);
  });

  it('checks that announcements end after they start', () => {
    const result = announcementCreate.safeParse({
      title: 'Enrollment',
      content: 'Enrollment opens soon.',
      start_date: '2026-06-10',
      expiry_date: '2026-06-01',
    });
    expect(result.success).toBe(false);
  });

  it('requires a department for representatives and a strong temporary password', () => {
    const base = { email: 'rep@example.edu', full_name: 'Rep', role: 'department_rep', temporary_password: 'Welcome2026x' };
    expect(userCreate.safeParse(base).success).toBe(false);
    expect(userCreate.safeParse({ ...base, department_id: DEPARTMENT }).success).toBe(true);
    expect(userCreate.safeParse({ ...base, department_id: DEPARTMENT, temporary_password: 'short1' }).success).toBe(false);
    expect(userCreate.safeParse({ ...base, department_id: DEPARTMENT, temporary_password: 'onlyletterspassword' }).success).toBe(false);
  });
});

describe('search filters', () => {
  it('quotes the search text so punctuation cannot change the filter', () => {
    expect(orIlike(['name', 'code'], 'a,b).or(x')).toBe('name.ilike."%a,b).or(x%",code.ilike."%a,b).or(x%"');
    expect(orIlike(['name'], '100%_"x"')).toBe('name.ilike."%100\\\\%\\\\_\\"x\\"%"');
  });
});

describe('loadConfig', () => {
  it('reads the environment and treats an empty secret key as missing', () => {
    const config = loadConfig({ ...ENV, SUPABASE_SECRET_KEY: '', CORS_ORIGINS: 'http://a.test/, http://b.test' });
    expect(config.supabase.secretKey).toBeUndefined();
    expect(config.corsOrigins).toEqual(['http://a.test', 'http://b.test']);
    expect(config.port).toBe(4000);
  });

  it('accepts the older service_role variable name', () => {
    const config = loadConfig({ ...ENV, SUPABASE_SECRET_KEY: undefined, SUPABASE_SERVICE_ROLE_KEY: 'legacy-key' });
    expect(config.supabase.secretKey).toBe('legacy-key');
  });

  it('refuses to start without the Supabase URL', () => {
    expect(() => loadConfig({ ...ENV, SUPABASE_URL: '' })).toThrow(/SUPABASE_URL/);
  });
});
