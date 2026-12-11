import { Routes } from '@angular/router';
import { HomeComponent } from './screens/home/home.component';
import { CategoriesComponent } from './screens/categories/categories.component';
import { FlashcardComponent } from './screens/flashcard/flashcard.component';
import { ListenComponent } from './screens/listen/listen.component';
import { MyWordsComponent } from './screens/my-words/my-words.component';
import { PlaceholderComponent } from './screens/placeholders/placeholder.component';

export const routes: Routes = [
  { path: '', component: HomeComponent },
  { path: 'categories', component: CategoriesComponent },
  // Placeholders until tasks 10 and 11 replace them.
  { path: 'session/flashcard/:categoryId', component: FlashcardComponent },
  // Start Now for a returning user: flashcards over the Learn Next list (any category).
  { path: 'session/learn-next', component: FlashcardComponent, data: { source: 'learn-next' } },
  { path: 'session/listen', component: ListenComponent },
  { path: 'my-words', component: MyWordsComponent },
  { path: '**', redirectTo: '' },
];
