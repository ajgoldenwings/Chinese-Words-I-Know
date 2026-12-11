import { CONFIDENCE_LABELS, getWordState, isKnown, type WordStateBand } from '../confidence';
import type { UserWordState, Word } from '../entities';

/** My Words filters. Each field is optional; filters combine with AND. */
export interface WordFilters {
  /** Confidence state band of the word. A word with no saved state counts as "new". */
  level?: WordStateBand;
  /** "known" is Known only; "not-known" is everything that is not Known yet. */
  learned?: 'known' | 'not-known';
  categoryId?: string;
  /** Only words in the Learn Next list. */
  learnNext?: boolean;
  /** Only words never practised (no state, or `timesSeenCount` of 0). */
  notSeen?: boolean;
}

export const NO_FILTERS: WordFilters = {};

export function hasActiveFilters(f: WordFilters): boolean {
  return !!(f.level || f.learned || f.categoryId || f.learnNext || f.notSeen);
}

/**
 * Words that match every active filter, in content order. This is the full list: the Almost There
 * top-10 cap does not apply. `learnNextIds` is the Learn Next list (top 20) from `buildWordLists`.
 */
export function filterWords(
  words: readonly Word[],
  states: Readonly<Record<string, UserWordState>>,
  filters: WordFilters,
  learnNextIds: ReadonlySet<string>,
): Word[] {
  return words.filter((w) => {
    const s = states[w.id];
    if (filters.categoryId && w.category !== filters.categoryId) return false;
    if (filters.level && (s ? getWordState(s) : 'new') !== filters.level) return false;
    if (filters.learned === 'known' && !(s && isKnown(s))) return false;
    if (filters.learned === 'not-known' && s && isKnown(s)) return false;
    if (filters.learnNext && !learnNextIds.has(w.id)) return false;
    if (filters.notSeen && s && s.timesSeenCount > 0) return false;
    return true;
  });
}

/** Plain-words summary, e.g. "Animals · Learning · 6 words". */
export function describeFilters(
  filters: WordFilters,
  count: number,
  categoryName: (id: string) => string,
): string {
  const parts: string[] = [];
  if (filters.categoryId) parts.push(categoryName(filters.categoryId));
  if (filters.level) parts.push(CONFIDENCE_LABELS[filters.level]);
  if (filters.learned === 'known') parts.push('Known only');
  if (filters.learned === 'not-known') parts.push('Not Known yet');
  if (filters.learnNext) parts.push('Learn Next');
  if (filters.notSeen) parts.push('Not seen yet');
  parts.push(count === 1 ? '1 word' : `${count} words`);
  return parts.join(' · ');
}
