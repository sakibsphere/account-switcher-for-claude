import { describe, expect, it } from 'vitest';
import { matchAccount } from '../src/core/match';
import type { Profile } from '../src/shared/types';

const p = (id: string, name: string, kind: Profile['kind'] = 'managed'): Profile => ({
  id,
  name,
  kind,
  color: 'terracotta',
  icon: 'initials',
  createdAt: '2026-11-29T00:00:00.000Z',
  lastOpenedAt: null,
});

const profiles = [p('default', 'Main', 'default'), p('a', 'Work'), p('b', 'Client Northwind'), p('c', 'Client Acme')];

describe('matchAccount', () => {
  it('matches exact names regardless of case and spacing', () => {
    expect(matchAccount('  work ', profiles)).toMatchObject({ kind: 'found', profile: { id: 'a' } });
  });

  it('matches by 1-based position', () => {
    expect(matchAccount('3', profiles)).toMatchObject({ kind: 'found', profile: { id: 'b' } });
  });

  it('understands "default" for the main profile', () => {
    expect(matchAccount('default', profiles)).toMatchObject({ kind: 'found', profile: { id: 'default' } });
  });

  it('matches a unique prefix or substring', () => {
    expect(matchAccount('client n', profiles)).toMatchObject({ kind: 'found', profile: { id: 'b' } });
    expect(matchAccount('acme', profiles)).toMatchObject({ kind: 'found', profile: { id: 'c' } });
  });

  it('reports ambiguity instead of guessing', () => {
    const r = matchAccount('client', profiles);
    expect(r.kind).toBe('ambiguous');
    if (r.kind === 'ambiguous') expect(r.candidates.map((c) => c.id)).toEqual(['b', 'c']);
  });

  it('returns none for unknown or empty input', () => {
    expect(matchAccount('gaming', profiles).kind).toBe('none');
    expect(matchAccount('  ', profiles).kind).toBe('none');
    expect(matchAccount('9', profiles).kind).toBe('none');
  });
});
