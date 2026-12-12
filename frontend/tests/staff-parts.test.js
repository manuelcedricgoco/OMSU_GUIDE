import { describe, expect, it } from 'vitest';
import { diffWords } from '../src/lib/diff.js';
import { missingFields, readableValue, toFormValues, toLocalDateTime, toPayload } from '../src/staff/fields.js';
import { auditAction, auditSentence, columnLabel, splitLabel, statusInfo, submissionKind } from '../src/staff/labels.js';
import { temporaryPassword } from '../src/staff/passwords.js';
import { canEditFor, isInReview, pendingChanges } from '../src/staff/records.js';

describe('diffWords', () => {
  const side = (parts, hidden) => parts.filter((part) => part.type !== hidden).map((part) => part.text).join('');

  it('marks the words that changed', () => {
    expect(diffWords('a four year program', 'a five year degree program')).toEqual([
      { type: 'same', text: 'a ' },
      { type: 'removed', text: 'four' },
      { type: 'added', text: 'five' },
      { type: 'same', text: ' year ' },
      { type: 'added', text: 'degree ' },
      { type: 'same', text: 'program' },
    ]);
  });

  it('gives both texts back exactly, line breaks included', () => {
    const before = 'First line.\n\nSecond  line, with spacing.';
    const after = 'First line, edited.\n\nThird line.\n';
    const parts = diffWords(before, after);
    expect(side(parts, 'added')).toBe(before);
    expect(side(parts, 'removed')).toBe(after);
  });

  it('handles empty and missing text', () => {
    expect(diffWords('', '')).toEqual([]);
    expect(diffWords(null, 'new')).toEqual([{ type: 'added', text: 'new' }]);
    expect(diffWords('old', undefined)).toEqual([{ type: 'removed', text: 'old' }]);
    expect(diffWords('same', 'same')).toEqual([{ type: 'same', text: 'same' }]);
  });

  it('marks very long texts as a whole instead of freezing the page', () => {
    const before = 'word '.repeat(3000);
    const after = 'other '.repeat(3000);
    expect(diffWords(before, after).map((part) => part.type)).toEqual(['removed', 'added']);
  });
});

describe('form values', () => {
  const fields = [
    { name: 'title', type: 'text', required: true, label: 'Title' },
    { name: 'kind', type: 'select', required: true, label: 'Kind', initial: 'general' },
    { name: 'units', type: 'number', nullable: true, label: 'Units' },
    { name: 'position', type: 'number', label: 'Position' },
    { name: 'skills', type: 'list', label: 'Skills' },
    { name: 'shown', type: 'checkbox', label: 'Shown' },
    { name: 'note', type: 'textarea', required: true, label: 'Note', showIf: (values) => values.shown },
  ];

  it('start from a record, or from each field’s first value', () => {
    expect(toFormValues(fields, null)).toEqual({ title: '', kind: 'general', units: '', position: '', skills: '', shown: false, note: '' });
    expect(toFormValues(fields, { title: 'A', kind: 'x', units: 0, position: 2, skills: ['One', 'Two'], shown: true, note: null })).toEqual({
      title: 'A',
      kind: 'x',
      units: '0',
      position: '2',
      skills: 'One\nTwo',
      shown: true,
      note: '',
    });
  });

  it('become an API body: trimmed, typed, and without fields that do not apply', () => {
    const values = { title: ' A ', kind: 'general', units: '', position: '', skills: ' One \n\n Two', shown: false, note: 'hidden' };
    // A blank position is left to the database; blank units mean "none".
    expect(toPayload(fields, values)).toEqual({ title: 'A', kind: 'general', units: null, skills: ['One', 'Two'], shown: false });
    // Something that is not a number reaches the API as typed, so its message can explain it.
    expect(toPayload(fields, { ...values, units: '3 units' }).units).toBe('3 units');
    expect(toPayload(fields, { ...values, units: '2.5' }).units).toBe(2.5);
  });

  it('report required fields, only when they apply', () => {
    expect(missingFields(fields, { title: ' ', kind: '', shown: false })).toEqual({ title: 'Title is required.', kind: 'Choose the kind.' });
    expect(missingFields(fields, { title: 'A', kind: 'x', shown: true, note: '' })).toEqual({ note: 'Note is required.' });
  });

  it('keep dates in this computer’s time zone', () => {
    const iso = new Date(2026, 11, 1, 8, 5).toISOString();
    expect(toLocalDateTime(iso)).toBe('2026-12-01T08:05');
    expect(toPayload([{ name: 'at', type: 'datetime', nullable: true }], { at: '2026-12-01T08:05' }).at).toBe(iso);
    expect(toLocalDateTime('not a date')).toBe('');
  });

  it('read as words for reviewers', () => {
    expect(readableValue({ type: 'select', options: [{ value: 'ge', label: 'General education' }] }, 'ge')).toBe('General education');
    expect(readableValue({ type: 'checkbox' }, false)).toBe('No');
    expect(readableValue({ type: 'list' }, [])).toBeNull();
    expect(readableValue({ type: 'text' }, '')).toBeNull();
    expect(readableValue(undefined, 4)).toBe('4');
  });
});

describe('labels', () => {
  it('split a code from a name', () => {
    expect(splitLabel('BSIT · Information Technology')).toEqual({ code: 'BSIT', name: 'Information Technology' });
    expect(splitLabel('Web developer')).toEqual({ code: null, name: 'Web developer' });
    expect(splitLabel(null)).toEqual({ code: null, name: '' });
  });

  it('name submissions and audit entries in plain words', () => {
    expect(submissionKind({ entity_type: 'subject', change_type: 'create' })).toBe('New subject');
    expect(submissionKind({ entity_type: 'career_pathway', change_type: 'update' })).toBe('Changes to a career');
    expect(submissionKind({ entity_type: 'curriculum_version', change_type: 'create' })).toBe('Curriculum version');
    expect(auditAction('status:resolved', 'feedback')).toBe('Set to “Corrected”');
    expect(auditSentence({ action: 'create', entity_type: 'faqs' })).toBe('Added common question');
    expect(auditSentence({ action: 'status:rejected', entity_type: 'review_requests' })).toBe('Submission set to “Returned”');
    expect(columnLabel('effective_school_year')).toBe('Effective school year');
    expect(columnLabel('department_id')).toBe('Department');
  });

  it('give every status a readable name, known or not', () => {
    expect(statusInfo('under_review').label).toBe('In review');
    expect(statusInfo('draft', 'review').label).toBe('Changes not submitted');
    expect(statusInfo('something_new').label).toBe('something new');
    expect(statusInfo(null).label).toBe('');
  });
});

describe('temporary passwords', () => {
  it('meet the API’s rules, are easy to read aloud, and differ every time', () => {
    const passwords = Array.from({ length: 200 }, temporaryPassword);
    for (const password of passwords) expect(password).toMatch(/^[abcdefghjkmnpqrstuvwxyz]{4}-[abcdefghjkmnpqrstuvwxyz]{4}-[2-9]{4}$/);
    expect(new Set(passwords).size).toBe(200);
  });
});

describe('who can edit', () => {
  const rep = { role: 'department_rep', department_id: 'a', permissions: { edit_academic_content: true } };
  const admin = { role: 'content_admin', department_id: null, permissions: { edit_academic_content: true } };
  const system = { role: 'system_admin', department_id: null, permissions: { edit_academic_content: false } };

  it('follows the roles', () => {
    expect([canEditFor(rep, 'a'), canEditFor(rep, 'b'), canEditFor(rep, null)]).toEqual([true, false, false]);
    expect([canEditFor(admin, 'a'), canEditFor(admin, null)]).toEqual([true, true]);
    expect([canEditFor(system, 'a'), canEditFor(undefined, 'a')]).toEqual([false, false]);
  });

  it('locks a record while it is in review', () => {
    expect(isInReview(null)).toBe(false);
    expect(isInReview({ status: 'draft' })).toBe(false);
    expect(isInReview({ status: 'approved' })).toBe(true);
    expect(pendingChanges({ open_review: { change_type: 'update', proposed_changes: { overview: 'x' } } })).toEqual({ overview: 'x' });
    expect(pendingChanges({ open_review: { change_type: 'create', proposed_changes: null } })).toBeNull();
    expect(pendingChanges({ open_review: null })).toBeNull();
  });
});
