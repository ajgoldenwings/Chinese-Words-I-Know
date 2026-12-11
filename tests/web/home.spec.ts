import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import type { Category, Word } from '@shared/entities';
import { AppStore, APP_STORAGE, MemoryStorage, createDefaultWordState } from '@shared/store';
import { HomeComponent } from '../../src/web/app/screens/home/home.component';

interface TestContent {
  contentVersion: number;
  categories: Category[];
  words: Word[];
}

const cat = (id: string): Category => ({ id, name: id, emoji: '🐾' }) as unknown as Category;
const word = (id: string, category: string, imageAsset: string | null = null): Word =>
  ({
    id,
    simplified: id,
    pinyin: id,
    english: id,
    category,
    imageAsset,
    audioAsset: null,
    tags: [],
    frequencyTier: 1,
  }) as unknown as Word;

const content = (imaged: number): TestContent => ({
  contentVersion: 1,
  categories: [cat('colors'), cat('animals'), cat('food')],
  words: [
    word('red', 'colors'),
    ...Array.from({ length: 5 }, (_, i) => word(`a${i}`, 'animals', i < imaged ? `a${i}` : null)),
    word('rice', 'food'),
    word('egg', 'food'),
  ],
});

function setup(custom?: TestContent) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: APP_STORAGE, useValue: new MemoryStorage() }],
  });
  const fixture: ComponentFixture<HomeComponent> = TestBed.createComponent(HomeComponent);
  // The content is read lazily, so swapping it before the first render is enough.
  if (custom) {
    (fixture.componentInstance as unknown as { content: TestContent }).content = custom;
    (fixture.componentInstance as unknown as { categories: Category[] }).categories =
      custom.categories;
  }
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const store = TestBed.inject(AppStore);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  /** Unfold the Categories tile so the category tiles render. */
  const openCategories = () => {
    (el.querySelector('[data-testid="categories-toggle"]') as HTMLElement).click();
    fixture.detectChanges();
  };
  const click = (testId: string) => {
    (el.querySelector(`[data-testid="${testId}"]`) as HTMLElement).click();
  };
  return { fixture, el, navigate, store, click, openCategories };
}

function learn(store: InstanceType<typeof AppStore>, id: string, score = 0.4, seen = 6) {
  store.setWordState({ ...createDefaultWordState(id), confidenceScore: score, timesSeenCount: seen });
}

describe('HomeComponent', () => {
  it('renders Start Now, Categories, My Words and the settings gear', () => {
    const { el, openCategories } = setup();
    expect(el.querySelector('[data-testid="category"]')).toBeNull();
    openCategories();
    expect(el.querySelector('[data-testid="start-now"]')?.textContent).toContain('Start Now');
    expect(el.querySelector('[data-testid="category"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="my-words"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="settings"]')).not.toBeNull();
    expect(el.querySelector('[role="tablist"], [role="menubar"]')).toBeNull();
  });

  it('shows a masthead with the logo and the title, outside the grid, with no nav role', () => {
    const { el } = setup();
    const mast = el.querySelector('[data-testid="masthead"]') as HTMLElement;
    expect(mast.querySelector('h1')?.getAttribute('aria-label')).toBe('Chinese Words I Know');
    expect(mast.querySelector('[data-testid="logo"]')?.getAttribute('src')).toBe('assets/images/logo/logo.png');
    expect(el.querySelector('[data-testid="bento-grid"]')?.contains(mast)).toBe(false);
    expect(el.querySelector('nav, [role="navigation"]')).toBeNull();
  });
  describe('bento grid', () => {
    it('lists Start Now first, then Categories, which holds every category as a tile', () => {
      const { el, openCategories } = setup(content(0));
      expect(el.querySelectorAll('[data-testid="category"]').length).toBe(0);
      openCategories();
      const grid = el.querySelector('[data-testid="bento-grid"]') as HTMLElement;
      expect(grid.firstElementChild?.getAttribute('data-testid')).toBe('start-now');
      expect(grid.children[1].querySelector('[data-testid="categories-toggle"]')).not.toBeNull();
      expect(el.querySelectorAll('[data-testid="category"]').length).toBe(3);
    });

    it('uses 2, 4, 6 and 8 columns by width', () => {
      const { el } = setup(content(0));
      const cls = (el.querySelector('[data-testid="bento-grid"]') as HTMLElement).className;
      for (const c of ['grid-cols-2', 'sm:grid-cols-4', 'lg:grid-cols-6', '2xl:grid-cols-8', 'grid-flow-dense']) {
        expect(cls).toContain(c);
      }
    });

    it('Categories toggles open and closed, reports aria-expanded, and Escape closes it', () => {
      const { fixture, el, openCategories } = setup(content(0));
      const toggle = el.querySelector('[data-testid="categories-toggle"]') as HTMLElement;
      expect(toggle.getAttribute('aria-expanded')).toBe('false');
      document.body.appendChild(el);
      openCategories();
      expect(toggle.getAttribute('aria-expanded')).toBe('true');
      expect(el.querySelector('#categories-panel')?.getAttribute('role')).toBe('group');
      (el.querySelector('[data-testid="category"]') as HTMLElement).dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
      );
      fixture.detectChanges();
      expect(toggle.getAttribute('aria-expanded')).toBe('false');
      expect(el.querySelectorAll('[data-testid="category"]').length).toBe(0);
      expect(document.activeElement).toBe(toggle);
      openCategories();
      toggle.click();
      fixture.detectChanges();
      expect(el.querySelectorAll('[data-testid="category"]').length).toBe(0);
      el.remove();
    });
    it('a category without subcategories links straight to its flashcards', () => {
      const { el, openCategories } = setup(content(0));
      openCategories();
      const link = el.querySelector('[data-testid="category"]') as HTMLAnchorElement;
      expect(link.getAttribute('href')).toBe('/session/flashcard/colors');
    });
  });

  describe('sub menu', () => {
    const withSubs = (): TestContent => {
      const c = content(0);
      (c.categories[1] as Category).subcategories = [
        { id: 'pets', name: 'Pets', emoji: '🐶' },
        { id: 'wild', name: 'Wild', emoji: '🦁' },
      ];
      (c.categories[2] as Category).subcategories = [{ id: 'fruit', name: 'Fruit', emoji: '🍎' }];
      return c;
    };
    const toggles = (el: HTMLElement) =>
      Array.from(el.querySelectorAll<HTMLElement>('[data-testid="category-toggle"]'));

    it('starts closed, unfolds All plus each subcategory, and closes when pressed again', () => {
      const { fixture, el, openCategories } = setup(withSubs());
      openCategories();
      const [animals] = toggles(el);
      expect(animals.getAttribute('aria-expanded')).toBe('false');
      expect(el.querySelectorAll('[data-testid="subcategory"]').length).toBe(0);

      animals.click();
      fixture.detectChanges();
      expect(animals.getAttribute('aria-expanded')).toBe('true');
      const group = el.querySelector(`#${animals.getAttribute('aria-controls')}`) as HTMLElement;
      expect(group.getAttribute('role')).toBe('group');
      expect(el.querySelector('[data-testid="subcategory-all"]')?.getAttribute('href')).toBe('/session/flashcard/animals');
      const subs = Array.from(el.querySelectorAll('[data-testid="subcategory"]'));
      expect(subs.map((a) => a.getAttribute('href'))).toEqual(['/session/flashcard/animals?sub=pets', '/session/flashcard/animals?sub=wild']);

      animals.click();
      fixture.detectChanges();
      expect(el.querySelectorAll('[data-testid="subcategory"]').length).toBe(0);
    });

    it('only one tile is open at a time', () => {
      const { fixture, el, openCategories } = setup(withSubs());
      openCategories();
      const [animals, food] = toggles(el);
      animals.click();
      fixture.detectChanges();
      food.click();
      fixture.detectChanges();
      expect(animals.getAttribute('aria-expanded')).toBe('false');
      expect(food.getAttribute('aria-expanded')).toBe('true');
      expect(el.querySelectorAll('[data-testid="subcategory"]').length).toBe(1);
    });

    it('Escape closes it and returns focus to the tile', () => {
      const { fixture, el, openCategories } = setup(withSubs());
      openCategories();
      const [animals] = toggles(el);
      document.body.appendChild(el);
      animals.click();
      fixture.detectChanges();
      (el.querySelector('[data-testid="subcategory"]') as HTMLElement).dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
      );
      fixture.detectChanges();
      expect(animals.getAttribute('aria-expanded')).toBe('false');
      expect(document.activeElement).toBe(animals);
      // The Categories tile stays open: Escape closes only the innermost menu.
      expect(el.querySelector('#categories-panel')).not.toBeNull();
      el.remove();
    });
  });

  describe('Start Now', () => {
    it('first launch goes to the animals flashcards', () => {
      const { click, navigate } = setup(content(0));
      click('start-now');
      expect(navigate).toHaveBeenCalledWith(['/session/flashcard', 'animals']);
    });

    it('returning user goes to the Learn Next flashcards', () => {
      const { click, navigate, store } = setup(content(0));
      learn(store, 'rice');
      click('start-now');
      expect(navigate).toHaveBeenCalledWith(['/session/learn-next']);
    });
    it('when Learn Next is empty, falls back to the recommended category', () => {
      const { click, navigate, store } = setup(content(0));
      // Every word at 0.6 or above, so Learn Next has nothing. 'egg' is Almost There, not Known.
      for (const id of ['red', 'a0', 'a1', 'a2', 'a3', 'a4', 'rice']) learn(store, id, 0.9);
      learn(store, 'egg', 0.7);
      click('start-now');
      expect(navigate).toHaveBeenCalledWith(['/session/flashcard', 'food']);
    });
  });
  describe('Listen & Tap', () => {
    it('is hidden when no category has 4 imaged words', () => {
      const { el } = setup(content(3));
      expect(el.querySelector('[data-testid="listen"]')).toBeNull();
    });

    it('is shown with the real seed content, which now has images', () => {
      const { el } = setup();
      expect(el.querySelector('[data-testid="listen"]')).not.toBeNull();
    });

    it('appears once a category has 4 imaged words', () => {
      const { el } = setup(content(4));
      expect(el.querySelector('[data-testid="listen"]')).not.toBeNull();
    });
  });

  describe('tap targets', () => {
    it('every interactive element declares at least 44px (11 rem units) of height', () => {
      const { el, openCategories } = setup(content(4));
      openCategories();
      const targets = el.querySelectorAll<HTMLElement>('button, a');
      expect(targets.length).toBeGreaterThan(4);
      for (const t of Array.from(targets)) {
        const cls = t.className;
        const ok =
          /\bsize-(1[1-9]|[2-9]\d)\b/.test(cls) || /\bmin-h-(1[1-9]|[2-9]\d|\[\d{2,}px\])/.test(cls);
        expect(ok, `${t.getAttribute('data-testid')} classes: ${cls}`).toBe(true);
      }
    });
  });
});
