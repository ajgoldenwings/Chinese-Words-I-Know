import { inject, Injectable, InjectionToken } from '@angular/core';
import { SwUpdate } from '@angular/service-worker';

/** What a manual update check found. */
export type UpdateResult = 'updated' | 'current' | 'failed';

/** Reloads the page. A token so tests can replace it. */
export const PAGE_RELOAD = new InjectionToken<() => void>('PAGE_RELOAD', {
  providedIn: 'root',
  factory: () => () => document.location.reload(),
});

/**
 * Lets a parent pick up a new deploy without closing the app. Wraps the Angular service worker.
 * `SwUpdate` is only provided when the service worker is registered, so it is injected as optional.
 */
@Injectable({ providedIn: 'root' })
export class UpdateService {
  private readonly sw = inject(SwUpdate, { optional: true });
  private readonly reload = inject(PAGE_RELOAD);

  /** False in development builds and in browsers without service worker support. */
  get isEnabled(): boolean {
    return !!this.sw?.isEnabled;
  }

  /** Reloads into the activated build. Progress is already in localStorage. */
  reloadPage(): void {
    this.reload();
  }

  /** Checks for a newer build and activates it when found. The caller then calls `reloadPage()`. Never throws. */
  async check(): Promise<UpdateResult> {
    if (!this.sw?.isEnabled) return 'failed';
    try {
      if (!(await this.sw.checkForUpdate())) return 'current';
      await this.sw.activateUpdate();
      return 'updated';
    } catch {
      return 'failed';
    }
  }
}
