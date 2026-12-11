import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { loadContent, type Content } from '@shared/content';

/** The category list. Tapping a category starts its flashcards. */
@Component({
  selector: 'app-categories',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './categories.component.html',
})
export class CategoriesComponent {
  protected readonly content: Content = loadContent();
  protected readonly categories = this.content.categories;
}
