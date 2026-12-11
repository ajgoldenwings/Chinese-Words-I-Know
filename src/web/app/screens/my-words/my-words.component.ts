import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import {
  applyManualOverride,
  CONFIDENCE_LABELS,
  confidenceLabel,
  isAlmostThere,
  isKnown,
  type WordStateBand,
} from '@shared/confidence';
import { loadContent } from '@shared/content';
import type { UserWordState, Word } from '@shared/entities';
import {
  buildWordLists,
  describeFilters,
  filterWords,
  hasActiveFilters,
  type WordFilters,
} from '@shared/lists';
import { activeWordStates, AppStore } from '@shared/store';
import { ImageService } from '../../services/image.service';
import { LongPressDirective } from './long-press.directive';

interface Section {
  id: 'known' | 'almost-there' | 'learn-next';
  title: string;
  empty: string;
  words: Word[];
  /** Confidence state label per word id. Only Almost There shows labels. */
  labels?: Readonly<Record<string, string>>;
}

@Component({
  selector: 'app-my-words',
  imports: [NgTemplateOutlet, RouterLink, LongPressDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './my-words.component.html',
})
export class MyWordsComponent {
  private readonly store = inject(AppStore);
  private readonly images = inject(ImageService);
  private readonly content = loadContent();
  private readonly emojiByCategory = new Map(this.content.categories.map((c) => [c.id, c.emoji]));
  private readonly failedImages = signal<ReadonlySet<string>>(new Set());

  protected readonly categories = this.content.categories;
  protected readonly levels = (Object.keys(CONFIDENCE_LABELS) as WordStateBand[]).map((id) => ({
    id,
    label: CONFIDENCE_LABELS[id],
  }));
  /** The active filters. With none active the three fixed sections show; otherwise one filtered list. */
  protected readonly filters = signal<WordFilters>({});
  protected readonly filtering = computed(() => hasActiveFilters(this.filters()));
  /** Orphaned states are excluded. */
  private readonly states = computed(() => {
    const states: Record<string, UserWordState> = {};
    for (const s of activeWordStates(this.store.wordStates(), this.content)) states[s.wordId] = s;
    return states;
  });
  private readonly lists = computed(() => buildWordLists(this.content.words, this.states()));
  protected readonly filtered = computed<Word[]>(() =>
    filterWords(
      this.content.words,
      this.states(),
      this.filters(),
      new Set(this.lists().learnNext.map((w) => w.id)),
    ),
  );
  protected readonly filterSummary = computed(() =>
    describeFilters(
      this.filters(),
      this.filtered().length,
      (id) => this.content.categories.find((c) => c.id === id)?.name ?? id,
    ),
  );
  /** Confidence label per filtered word, so a Level or Learned filter result is readable. */
  protected readonly filteredLabels = computed<Readonly<Record<string, string>>>(() => {
    const states = this.states();
    return Object.fromEntries(
      this.filtered().map((w) => [
        w.id,
        states[w.id] ? confidenceLabel(states[w.id]) : CONFIDENCE_LABELS.new,
      ]),
    );
  });
  /** Recomputed whenever the store changes. */
  protected readonly sections = computed<Section[]>(() => {
    const states = this.states();
    const lists = this.lists();
    const labels = Object.fromEntries(
      lists.almostThere.map((w) => [w.id, confidenceLabel(states[w.id])]),
    );
    return [
      {
        id: 'known',
        title: 'Known',
        empty: 'No words here yet. Keep practicing together.',
        words: lists.known,
      },
      {
        id: 'almost-there',
        title: 'Almost There',
        empty: 'No words here yet.',
        words: lists.almostThere,
        labels,
      },
      {
        id: 'learn-next',
        title: 'Learn Next',
        empty: 'No more words to suggest right now.',
        words: lists.learnNext,
      },
    ];
  });

  /** Turns a filter on, or off when it is already on. */
  protected toggle<K extends keyof WordFilters>(key: K, value: NonNullable<WordFilters[K]>): void {
    this.filters.update((f) => {
      const next = { ...f };
      if (f[key] === value) delete next[key];
      else next[key] = value;
      return next;
    });
  }
  protected clearFilters(): void {
    this.filters.set({});
  }
  /** The word whose detail view is open, and whether its override menu is showing. */
  protected readonly selected = signal<Word | null>(null);
  protected readonly menuOpen = signal(false);
  protected readonly bouncedId = signal<string | null>(null);
  private bounceTimer: ReturnType<typeof setTimeout> | undefined;

  protected readonly selectedStatus = computed(() => {
    const w = this.selected();
    if (!w) return '';
    const state = this.store.getWordState(w.id);
    return isKnown(state) ? 'Known' : isAlmostThere(state) ? 'Almost there' : 'Still learning';
  });

  protected open(word: Word): void {
    this.menuOpen.set(false);
    this.selected.set(word);
  }

  protected openMenu(word: Word): void {
    this.selected.set(word);
    this.menuOpen.set(true);
  }

  protected close(): void {
    this.menuOpen.set(false);
    this.selected.set(null);
  }

  protected markAs(direction: 'known' | 'unknown'): void {
    const w = this.selected();
    if (!w) return;
    this.store.setWordState(applyManualOverride(this.store.getWordState(w.id), direction));
    if (direction === 'known') {
      // The word moves to Known and bounces there once. Decoration only.
      this.bouncedId.set(w.id);
      clearTimeout(this.bounceTimer);
      this.bounceTimer = setTimeout(() => this.bouncedId.set(null), 600);
    }
    this.menuOpen.set(false);
  }

  protected imageUrl(word: Word): string | null {
    return this.failedImages().has(word.id) ? null : this.images.wordImageUrl(word.imageAsset);
  }

  protected emoji(word: Word): string {
    return this.emojiByCategory.get(word.category) ?? '🀄';
  }

  protected onImageError(word: Word): void {
    this.failedImages.update((s) => new Set(s).add(word.id));
  }
}
