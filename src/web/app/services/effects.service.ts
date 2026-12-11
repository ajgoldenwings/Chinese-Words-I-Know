import { DOCUMENT } from '@angular/common';
import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { AppStore } from '@shared/store';

/** How much playful motion runs. `reduced` keeps gentle fades only; `off` keeps none. */
export type EffectsMode = 'full' | 'reduced' | 'off';
/** Number of different celebrations (see `.fx-burst` in styles.css). */
export const CELEBRATION_COUNT = 3;

/**
 * The one place that decides how much decoration runs (ux/accessibility.md, Motion).
 * It writes `data-effects` on the root element; every effect in `styles.css` is gated on it,
 * so a screen opts in by adding a class and never checks the mode itself.
 * Effects never change scores or tap targets, and right and wrong feedback does not depend on them.
 */
@Injectable({ providedIn: 'root' })
export class EffectsService {
  private readonly store = inject(AppStore);
  private readonly doc = inject(DOCUMENT);
  private readonly systemReduced = signal(false);
  private last = -1;

  /** The device's `prefers-reduced-motion` always wins: it can lower the app setting, never raise it. */
  readonly mode = computed<EffectsMode>(() => {
    const { effectsEnabled, effectsReduced } = this.store.settings();
    if (!effectsEnabled) return 'off';
    return effectsReduced || this.systemReduced() ? 'reduced' : 'full';
  });

  constructor() {
    const query = this.doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (query) {
      this.systemReduced.set(query.matches);
      query.addEventListener?.('change', (e) => this.systemReduced.set(e.matches));
    }
    effect(() => this.doc.documentElement.setAttribute('data-effects', this.mode()));
  }

  /** Picks a celebration, never the same one twice in a row. */
  nextCelebration(random: () => number = Math.random): number {
    let next = Math.floor(random() * CELEBRATION_COUNT) % CELEBRATION_COUNT;
    if (next === this.last) next = (next + 1) % CELEBRATION_COUNT;
    this.last = next;
    return next;
  }
}
