import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { APP_STORAGE, AppStore, MemoryStorage } from '@shared/store';
import { FlashcardComponent } from '../../src/web/app/screens/flashcard/flashcard.component';
import { CELEBRATION_COUNT, EffectsService } from '../../src/web/app/services/effects.service';
import { FIXED_ORDER } from './fixed-order';

function setup(systemReduced = false) {
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: systemReduced && q.includes('reduce'),
    addEventListener: () => undefined,
  }));
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: 'session/flashcard/:categoryId', component: FlashcardComponent }]),
      { provide: APP_STORAGE, useValue: new MemoryStorage() },
      FIXED_ORDER,
    ],
  });
  const store = TestBed.inject(AppStore);
  const effects = TestBed.inject(EffectsService);
  const attr = () => {
    TestBed.tick();
    return document.documentElement.getAttribute('data-effects');
  };
  return { store, effects, attr };
}

afterEach(() => vi.unstubAllGlobals());

describe('EffectsService', () => {
  it('is Full by default and writes data-effects on the root element', () => {
    const { effects, attr } = setup();
    expect(effects.mode()).toBe('full');
    expect(attr()).toBe('full');
  });

  it('follows the two flags: Reduced, then Off', () => {
    const { store, effects, attr } = setup();
    store.updateSettings({ effectsReduced: true });
    expect(effects.mode()).toBe('reduced');
    expect(attr()).toBe('reduced');
    store.updateSettings({ effectsEnabled: false });
    expect(effects.mode()).toBe('off');
    expect(attr()).toBe('off');
  });

  it('prefers-reduced-motion lowers Full to Reduced, and never raises Off', () => {
    const { store, effects } = setup(true);
    expect(effects.mode()).toBe('reduced');
    store.updateSettings({ effectsEnabled: false });
    expect(effects.mode()).toBe('off');
  });

  it('never picks the same celebration twice in a row', () => {
    const { effects } = setup();
    let last = -1;
    for (let i = 0; i < 30; i++) {
      const next = effects.nextCelebration(() => 0.1);
      expect(next).toBeLessThan(CELEBRATION_COUNT);
      expect(next).not.toBe(last);
      last = next;
    }
  });
});

describe('Effects on the flashcard screen', () => {
  async function open(flags: Partial<{ effectsEnabled: boolean; effectsReduced: boolean }> = {}) {
    const { store } = setup();
    store.updateSettings(flags);
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/session/flashcard/animals');
    harness.detectChanges();
    const el = harness.routeNativeElement as HTMLElement;
    const tap = (selector: string) => {
      (el.querySelector(selector) as HTMLElement).click();
      harness.detectChanges();
    };
    return { el, tap, store };
  }

  it('shows a burst on ✓ that never blocks the next card, and none on ✗', async () => {
    const { el, tap } = await open();
    tap('main > button');
    tap('.not-yet');
    expect(el.querySelector('[data-testid="burst"]')).toBeNull();
    tap('main > button');
    tap('.got-it');
    expect(el.querySelector('[data-testid="burst"]')).not.toBeNull();
    expect(el.querySelector('.got-it')).toBeNull(); // the next card is already showing
  });

  it('shows no burst when effects are Reduced or Off, but the answer still scores', async () => {
    for (const flags of [{ effectsReduced: true }, { effectsEnabled: false }]) {
      const { el, tap, store } = await open(flags);
      tap('main > button');
      tap('.got-it');
      expect(el.querySelector('[data-testid="burst"]')).toBeNull();
      expect(Object.keys(store.wordStates()).length).toBe(1);
    }
  });
});
