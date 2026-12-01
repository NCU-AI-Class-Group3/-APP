import { describe, expect, it } from 'vitest';
import { MOCK_BODIES } from '../mocks/mockBodies';
import { safeHttpUrl, searchBodies } from './search';

describe('searchBodies', () => {
  it('matches zh name, en name (case-insensitive) and id', () => {
    expect(searchBodies(MOCK_BODIES, '火星').map((b) => b.id)).toEqual(['mars']);
    expect(searchBodies(MOCK_BODIES, 'MARS').map((b) => b.id)).toEqual(['mars']);
    expect(searchBodies(MOCK_BODIES, 'earth').map((b) => b.id)).toEqual(['earth']);
  });
  it('returns [] for empty / whitespace / unknown queries', () => {
    expect(searchBodies(MOCK_BODIES, '')).toEqual([]);
    expect(searchBodies(MOCK_BODIES, '   ')).toEqual([]);
    expect(searchBodies(MOCK_BODIES, 'zzz')).toEqual([]);
  });
  it('treats HTML as plain text (no match, no throw)', () => {
    expect(searchBodies(MOCK_BODIES, '<img src=x onerror=alert(1)>')).toEqual([]);
  });
});

describe('safeHttpUrl', () => {
  it('allows only http(s)', () => {
    expect(safeHttpUrl('https://science.nasa.gov/')).toBe('https://science.nasa.gov/');
    expect(safeHttpUrl('http://example.com')).toBe('http://example.com/');
    for (const bad of ['javascript:alert(1)', 'data:text/html,<script>', 'vbscript:x', 'not a url', '']) expect(safeHttpUrl(bad)).toBeNull();
  });
});
