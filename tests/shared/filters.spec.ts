import { describe, expect, it } from 'vitest';
import { loadContent } from '@shared/content';
import type { UserWordState } from '@shared/entities';
import { describeFilters, filterWords, hasActiveFilters } from '@shared/lists';

const { words } = loadContent();
const state = (wordId: string, confidenceScore: number, timesSeenCount: number): UserWordState =>
  ({ wordId, confidenceScore, timesSeenCount, manualOverride: null }) as UserWordState;

describe('My Words filters', () => {
  const a = words[0];
  const b = words[1];
  const states = { [a.id]: state(a.id, 0.4, 3), [b.id]: state(b.id, 0.9, 6) };
  const none = new Set<string>();

  it('no filters returns every word', () => {
    expect(hasActiveFilters({})).toBe(false);
    expect(filterWords(words, states, {}, none)).toHaveLength(words.length);
  });
  it('Level matches the confidence band, and a word with no state is New', () => {
    expect(filterWords(words, states, { level: 'learning' }, none).map((w) => w.id)).toEqual([a.id]);
    const fresh = filterWords(words, states, { level: 'new' }, none);
    expect(fresh).toHaveLength(words.length - 2);
  });
  it('Learned splits Known from not Known yet', () => {
    expect(filterWords(words, states, { learned: 'known' }, none).map((w) => w.id)).toEqual([b.id]);
    expect(filterWords(words, states, { learned: 'not-known' }, none)).toHaveLength(words.length - 1);
  });
  it('Not seen yet excludes practised words', () => {
    const r = filterWords(words, states, { notSeen: true }, none);
    expect(r.some((w) => w.id === a.id || w.id === b.id)).toBe(false);
  });
  it('Learn Next uses the given ids', () => {
    expect(filterWords(words, states, { learnNext: true }, new Set([b.id])).map((w) => w.id)).toEqual([b.id]);
  });
  it('filters combine', () => {
    const r = filterWords(words, states, { categoryId: a.category, level: 'learning' }, none);
    expect(r.map((w) => w.id)).toEqual([a.id]);
    expect(filterWords(words, states, { categoryId: b.category, level: 'new', learned: 'known' }, none)).toEqual([]);
  });
  it('describes the filter in plain words', () => {
    expect(describeFilters({ categoryId: 'animals', level: 'learning' }, 6, () => 'Animals')).toBe('Animals · Learning · 6 words');
    expect(describeFilters({ notSeen: true }, 1, () => '')).toBe('Not seen yet · 1 word');
  });
});
