import { ChangeDetectionStrategy, Component, input } from '@angular/core';

const PARTICLES = [0, 45, 90, 135, 180, 225, 270, 315];

/**
 * A short burst of knit-orange dots, stars or hearts. Decoration only: it ignores taps, is hidden
 * from screen readers, and shows only when effects are Full (see `.fx-burst` in styles.css).
 * Place it inside a `relative` or `fixed` parent.
 */
@Component({
  selector: 'app-burst',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'fx-burst', 'aria-hidden': 'true', '[attr.data-variant]': 'variant()', 'data-testid': 'burst' },
  template: `@for (a of angles; track a) {<span class="fx-particle" [style.--a]="a + 'deg'"></span>}`,
})
export class BurstComponent {
  /** 0 dots, 1 stars, 2 hearts. */
  readonly variant = input(0);
  protected readonly angles = PARTICLES;
}
