import { describe, expect, it } from 'vitest';
import { safeReturnPath, searchResultLink } from '../src/lib/links.js';

const id = '7d5f2c3a-1111-4222-8333-944455556666';

describe('search result links', () => {
  it('sends each kind of result to the page that shows it', () => {
    expect(searchResultLink({ result_type: 'program', result_id: id, link_key: 'BSIT' })).toBe('/programs/BSIT');
    expect(searchResultLink({ result_type: 'subject', result_id: id, link_key: id })).toBe(`/subjects/${id}`);
    expect(searchResultLink({ result_type: 'career', result_id: id, link_key: 'BSBA-FM' })).toBe(
      `/careers?program=BSBA-FM#career-${id}`,
    );
    expect(searchResultLink({ result_type: 'department', result_id: id, code: 'CSD', link_key: id })).toBe('/departments/CSD');
    expect(searchResultLink({ result_type: 'office', result_id: id })).toBe(`/directory#office-${id}`);
    expect(searchResultLink({ result_type: 'faq', result_id: id })).toBe(`/info#faq-${id}`);
    expect(searchResultLink({ result_type: 'glossary', result_id: id })).toBe(`/info#term-${id}`);
    expect(searchResultLink({ result_type: 'unknown', result_id: id })).toBe('/');
  });

  it('encodes codes so they cannot change the path', () => {
    expect(searchResultLink({ result_type: 'program', link_key: '../admin?x' })).toBe('/programs/..%2Fadmin%3Fx');
  });
});

describe('return paths from the address bar', () => {
  it('keeps paths on this site', () => {
    expect(safeReturnPath('/programs/BSIT/curriculum?version=abc#y1-first')).toBe('/programs/BSIT/curriculum?version=abc#y1-first');
  });

  it('drops anything that could lead to another site', () => {
    for (const value of ['https://evil.example', '//evil.example', '/\\evil.example', 'javascript:alert(1)', '', null, undefined]) {
      expect(safeReturnPath(value)).toBe('');
    }
  });

  it('limits the length to what the API accepts', () => {
    expect(safeReturnPath(`/${'a'.repeat(900)}`)).toHaveLength(500);
  });
});
