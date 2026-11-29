import { describe, expect, it } from 'vitest';
import { isManagedProfileId, isProfileColor, isProfileId, nameKey, normalizeName } from '../src/core/validate';

describe('normalizeName', () => {
  it('trims and collapses whitespace', () => {
    expect(normalizeName('  Client   Work  ')).toEqual({ ok: true, name: 'Client Work' });
  });

  it('rejects empty and non-string names', () => {
    expect(normalizeName('   ').ok).toBe(false);
    expect(normalizeName(42).ok).toBe(false);
  });

  it('strips control and bidi override characters', () => {
    expect(normalizeName('Wo‮rk\u0007')).toEqual({ ok: true, name: 'Work' });
  });

  it('strips invisible format characters so a name cannot look blank', () => {
    expect(normalizeName('​⁠﻿').ok).toBe(false);
    expect(normalizeName('Wo​rk')).toEqual({ ok: true, name: 'Work' });
  });

  it('treats case and full-width variants as the same name', () => {
    expect(nameKey('Ｗｏｒｋ')).toBe(nameKey('work'));
  });

  it('counts characters, not UTF-16 units, for the length limit', () => {
    expect(normalizeName('অ'.repeat(40)).ok).toBe(true);
    expect(normalizeName('a'.repeat(41)).ok).toBe(false);
  });
});

describe('ids and colors', () => {
  it('accepts only v4 UUIDs or "default"', () => {
    expect(isManagedProfileId('3f2b8c1e-9d4a-4b6f-8e2a-1c5d7f9a0b3c')).toBe(true);
    expect(isProfileId('default')).toBe(true);
    expect(isProfileId('../../etc')).toBe(false);
    expect(isProfileId('3f2b8c1e-9d4a-4b6f-8e2a-1c5d7f9a0b3c/..')).toBe(false);
    expect(isManagedProfileId('default')).toBe(false);
  });

  it('knows the palette', () => {
    expect(isProfileColor('clay')).toBe(true);
    expect(isProfileColor('purple')).toBe(false);
  });
});
