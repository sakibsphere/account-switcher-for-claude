import type { Profile } from '../shared/types';

export type MatchResult =
  | { kind: 'found'; profile: Profile }
  | { kind: 'none' }
  | { kind: 'ambiguous'; candidates: Profile[] };

function fold(value: string): string {
  return value.normalize('NFKC').toLocaleLowerCase().replace(/\s+/g, ' ').trim();
}

/**
 * Find the account a person means from what they typed or said ("work", "Client N",
 * "main", "2"). Exact name wins, then a 1-based position, then prefix, then substring.
 */
export function matchAccount(query: string, profiles: Profile[]): MatchResult {
  const q = fold(query);
  if (!q) return { kind: 'none' };

  const exact = profiles.filter((p) => fold(p.name) === q);
  if (exact.length === 1) return { kind: 'found', profile: exact[0]! };

  if (/^\d{1,2}$/.test(q)) {
    const byIndex = profiles[Number(q) - 1];
    if (byIndex) return { kind: 'found', profile: byIndex };
  }

  if (q === 'default' || q === 'main account' || q === 'default account') {
    const def = profiles.find((p) => p.kind === 'default');
    if (def) return { kind: 'found', profile: def };
  }

  for (const test of [(n: string) => n.startsWith(q), (n: string) => n.includes(q)]) {
    const hits = profiles.filter((p) => test(fold(p.name)));
    if (hits.length === 1) return { kind: 'found', profile: hits[0]! };
    if (hits.length > 1) return { kind: 'ambiguous', candidates: hits };
  }
  return { kind: 'none' };
}
