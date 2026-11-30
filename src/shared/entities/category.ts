/** A named subset of a category's words: the words in the category that carry the tag `id`. */
export interface Subcategory {
  /** Slug. Equals the word tag, e.g. "pets". */
  id: string;
  /** Display name, e.g. "Pets" */
  name: string;
  emoji: string;
}

export interface Category {
  id: string;
  /** Display name, e.g. "Animals" */
  name: string;
  emoji: string;
  coverImage: string;
  /** Optional. Omitted or empty means the category has no subcategories. */
  subcategories?: Subcategory[];
}
