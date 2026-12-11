import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { loadContent, selectStartNowTarget, type Content } from '@shared/content';
import { AppStore } from '@shared/store';
import { SettingsPanelComponent } from '../settings/settings-panel.component';

/** Minimum number of words with an image a category needs for Listen & Tap. */
export const LISTEN_MIN_IMAGES = 4;

@Component({
  selector: 'app-home',
  imports: [RouterLink, SettingsPanelComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './home.component.html',
})
export class HomeComponent {
  private readonly store = inject(AppStore);
  private readonly router = inject(Router);

  protected readonly content: Content = loadContent();
  /** True when logo.png fails to load; the masthead then shows an emoji instead. */
  protected readonly logoFailed = signal(false);

  /** The title as lines of letters. Each letter gets a color and a stagger index. Decoration only. */
  protected readonly titleLines = (() => {
    const colors = ['#f43f5e', '#fb923c', '#facc15', '#4ade80', '#22d3ee', '#a78bfa', '#f472b6'];
    let i = 0;
    return [
      { text: 'Chinese', cls: 'text-5xl sm:text-7xl -rotate-3' },
      { text: 'Words', cls: 'text-6xl sm:text-8xl rotate-2' },
      { text: 'I Know!', cls: 'text-5xl sm:text-7xl -rotate-1' },
    ].map((l) => ({
      ...l,
      letters: [...l.text].map((char) => {
        const n = i++;
        return { char: char === ' ' ? '\u00a0' : char, i: n, color: colors[n % colors.length] };
      }),
    }));
  })();

  /** Set to true when the gear is tapped. The settings panel (task 12) reacts to it. */
  readonly settingsOpen = signal(false);

  protected readonly categories = this.content.categories;
  /** Whether the Categories tile is unfolded into the category tiles. Not persisted. */
  protected readonly categoriesOpen = signal(false);
  /** The category tile unfolded into its sub menu, or null. One at a time. Not persisted. */
  protected readonly openCategoryId = signal<string | null>(null);

  /** Soft tints for category tiles, repeated by position. Decoration only; each has a dark partner. */
  private static readonly TINTS = [
    'bg-rose-100 text-rose-950 dark:bg-rose-950 dark:text-rose-100',
    'bg-orange-100 text-orange-950 dark:bg-orange-950 dark:text-orange-100',
    'bg-yellow-100 text-yellow-950 dark:bg-yellow-900 dark:text-yellow-100',
    'bg-lime-100 text-lime-950 dark:bg-lime-950 dark:text-lime-100',
    'bg-cyan-100 text-cyan-950 dark:bg-cyan-950 dark:text-cyan-100',
    'bg-violet-100 text-violet-950 dark:bg-violet-950 dark:text-violet-100',
  ];

  protected readonly showListen = computed(() => {
    const counts = new Map<string, number>();
    for (const w of this.content.words) {
      if (w.imageAsset) counts.set(w.category, (counts.get(w.category) ?? 0) + 1);
    }
    return [...counts.values()].some((n) => n >= LISTEN_MIN_IMAGES);
  });

  constructor() {
    this.store.migrateContent(this.content);
  }

  protected tint(index: number): string {
    return HomeComponent.TINTS[index % HomeComponent.TINTS.length];
  }

  protected toggleCategories(): void {
    this.categoriesOpen.update((o) => !o);
    this.openCategoryId.set(null);
  }

  /** Escape closes the Categories tile (an open sub menu handles Escape first) and refocuses it. */
  protected closeCategories(event: Event): void {
    if (!this.categoriesOpen()) return;
    this.categoriesOpen.set(false);
    this.openCategoryId.set(null);
    (event.currentTarget as HTMLElement).querySelector<HTMLElement>('#categories-toggle')?.focus();
  }

  protected toggleCategory(id: string): void {
    this.openCategoryId.set(this.openCategoryId() === id ? null : id);
  }

  /** Escape closes the open sub menu and returns focus to its tile. */
  protected closeSubMenu(event: Event): void {
    if (this.openCategoryId() === null) return;
    event.stopPropagation();
    this.openCategoryId.set(null);
    (event.currentTarget as HTMLElement).querySelector<HTMLElement>('button')?.focus();
  }

  openSettings(): void {
    this.settingsOpen.set(true);
  }

  /** First launch: Animals. Returning user: the Learn Next words. Always flashcards. */
  startNow(): void {
    const target = selectStartNowTarget(this.content, this.store.wordStates());
    if (target?.kind === 'learn-next') void this.router.navigate(['/session/learn-next']);
    else if (target) void this.router.navigate(['/session/flashcard', target.categoryId]);
  }
}
