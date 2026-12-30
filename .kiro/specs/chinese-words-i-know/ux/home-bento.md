# Home Screen: Bento Grid

← [Design](../design.md) · [First-Run Experience](first-run.md)

The home screen is a **bento grid**: one large Start Now tile and a set of smaller tiles of different sizes, packed edge to edge in a CSS grid. The grid reflows as the window grows or shrinks, so the same screen works on a phone, a tablet and a desktop browser.

## Tiles

| Tile | Content | Action |
|---|---|---|
| **Start Now** | Largest tile, always first, strongest color | Same behavior as in [First-Run Experience](first-run.md) |
| **Categories** | Wide tile with 📚 and the name, directly after Start Now. A `▾` chevron shows it opens | Unfolds in place into the category tiles (see [Categories tile](#categories-tile-the-expanding-group)) |
| **Category** (one per category, inside Categories) | Large emoji and the category name | No subcategories: starts that category's flashcards. With subcategories: expands in place (see [Sub menu](#sub-menu-the-expanding-tile)) |
| **Listen & Tap** | Wide tile. Shown only under the existing rule (a category with 4 or more words with an image) | Opens `/session/listen` |
| **My Words** | Wide tile | Opens `/my-words` |

A playful [masthead](#masthead) with the logo and the app name sits above the grid. The faint settings gear stays in the top corner, outside the grid and outside the masthead. There is no navigation bar, tab bar, or menu: the masthead is a sticker, not a header bar. Category tiles are grouped behind the single Categories tile, so the home screen stays short however many categories there are.

## Responsive layout

The grid is a CSS grid with a column count that changes at Tailwind's breakpoints. Tiles span columns, so the pattern stays balanced at each size. Rows are `minmax(7rem, auto)`, so a tile grows with its text and with the user's font size. The grid is centered with a maximum width of `96rem`, so very wide screens do not stretch tiles.

| Width | Breakpoint | Columns | Start Now | Listen & Tap, My Words | Category |
|---|---|---|---|---|---|
| Under 640px | default | 2 | 2 columns × 2 rows | 2 columns each | 1 column |
| 640px and up | `sm` | 4 | 2 columns × 2 rows | 2 columns each | 1 column |
| 1024px and up | `lg` | 6 | 3 columns × 2 rows | 3 columns each | 1 column |
| 1536px and up | `2xl` | 8 | 4 columns × 2 rows | 4 columns each | 1 column |

- The gap between tiles is `0.75rem` (`gap-3`), and `1rem` from `lg` up
- `grid-auto-flow: dense` fills holes, so an expanded tile never leaves an empty cell behind it
- All sizes are in `rem` and follow the fluid root size in [Accessibility](accessibility.md#fluid-size), so tiles, text and emoji grow from a phone up to 1536px wide. The column breakpoints above do not move
- Resizing the window (or rotating a device) changes the layout live with no reload. Nothing is measured in JavaScript: the layout is pure CSS
- The page scrolls vertically when the grid is taller than the screen, as before. Start Now stays first
- Category tiles are tinted from a fixed palette of six soft colors, repeated by position in content order. Every tint has a `dark:` partner. The tint is decoration only: the emoji and the name identify a tile

## Masthead
A decorative block above the grid, centered, `max-w-3xl`. It is not a navigation bar: it has no links, no buttons and no `nav` or `role="navigation"`, and the settings gear is not part of it.
- **Logo:** `assets/images/logo/logo.png` (relative path) at 9rem, 12rem from `sm`, tilted -8°, with the `word-image` class (dark-mode outline). It sits on a rainbow sunburst (a conic gradient, masked to a circle) inside a soft white disc (`dark:` partner included). Four floating emojis (✨ ⭐ 🎈 🌈) sit around it. If the image fails to load, the logo becomes 🧶. It never throws and never leaves a gap
- **Title:** an `h1` with `aria-label="Chinese Words I Know"`. The visible letters are `aria-hidden` and set on three lines, "Chinese", "Words" and "I Know!", at different sizes (`text-5xl`/`7xl`, `6xl`/`8xl`) and tilts. The English title only: no characters or pinyin, because those are off by default
- **Letters:** each letter takes a color from a fixed rainbow of seven, by position, with a dark outline (`-webkit-text-stroke`, `paint-order: stroke fill`) so it reads on light and dark backgrounds. The wavy baseline and small rotation per letter come from `--i`, set per letter
- **Motion** (`full` effects only, so `reduced` and `off` show it still): sunburst spins over 24s, logo wobbles over 3s (0.6s on hover, squishes when pressed), sparkles float, and letters hop one after another every 2.4s. Motion is decoration: it never moves a tap target and nothing waits on it
- **Layout:** it takes the space of the page's top padding, and the grid follows with a `1rem` gap. The page still scrolls as one

## Categories tile: the expanding group
The Categories tile uses the same unfold-in-place pattern as the sub menu below, one level up.
- Closed: a wide tile (2 columns, 3 from `lg`, 4 from `2xl`, like My Words) with a `▾` chevron. Pressing it makes it `col-span-full` and unfolds all category tiles inside it, in a grid with the same column counts as the main grid. Pressing it again closes it
- Closed on every visit to home. The state is a component signal and is not saved
- The header is a `<button>` with `aria-expanded` and `aria-controls` pointing at the group (`role="group"`, `aria-label` "Categories"). Opening does not move focus. Closed category tiles are not rendered
- `Escape` closes the innermost open menu: an open sub menu first, otherwise the Categories tile, returning focus to its header. Closing Categories also closes any open sub menu
- Opening motion is the same 150ms fade and scale as the sub menu, and it is skipped under `prefers-reduced-motion: reduce`
## Sub menu: the expanding tile

Some categories have **subcategories** (for example Animals has Pets, Wild and Farm). The sub menu lives inside the grid and is not a separate menu, drawer or modal.

**Pattern: the tile unfolds in place.** Pressing a category tile that has subcategories makes that tile grow to the full width of the grid (`col-span-full`) and span two rows. The other tiles flow around it (`dense` packing). Inside it, smaller **sub-tiles** appear:

1. **All &lt;Category&gt;** first, a wide sub-tile that starts the whole category
2. One sub-tile per subcategory, each with its own emoji and name, in content order

Rules:

- **One open at a time.** Pressing another subcategory-bearing tile closes the open one and opens that one
- **Pressing the open tile's header again closes it.** `Escape` closes it too and returns focus to the tile
- **Categories without subcategories never expand.** Pressing them goes straight to their flashcards
- **Closed on every visit to home.** The state is a component signal and is not saved
- **Header:** the expanded tile's header row is the same `<button>` as the closed tile. It shows the emoji, the name and a `▴` chevron. A closed tile that has subcategories shows a small `▾` chevron in its corner, so a parent can tell it opens something
- **Sub-tiles are links** to `/session/flashcard/<categoryId>` (All) or `/session/flashcard/<categoryId>?sub=<subId>` (a subcategory). They are at least 44×44pt and their text is at least 20pt
- **Accessibility:** the header button has `aria-expanded` and `aria-controls` pointing at the sub-tile group. The group has `role="group"` and an `aria-label` of "<Category> subcategories". Opening does not move focus, so the next Tab stop is the first sub-tile. Closed sub-tiles are not rendered, so they are not focusable or read aloud
- **Motion:** sub-tiles fade and scale in over 150ms. Under `prefers-reduced-motion: reduce` they appear at once

## Subcategory data

A subcategory is a named subset of a category's words, picked by **tag**.

```ts
Subcategory
  id: string       // slug; equals the tag a word carries, e.g. "pets"
  name: string     // "Pets"
  emoji: string    // 🐶

Category
  ...
  subcategories?: Subcategory[]   // optional; omitted or empty means the category has none
```

- A word belongs to a subcategory when it is in that category and its `tags` include the subcategory `id`. A word can belong to more than one
- `categories.json` is validated on load: each subcategory `id` is a slug, ids are unique within the category, and at least one word of the category carries the tag. A broken subcategory fails the build the same way a broken word does
- Adding or changing subcategories does not rename any slug and does not change `contentVersion`
- Seed subcategories: **Animals** → Pets (`pets`, 🐶), Wild (`wild`, 🦁), Farm (`farm`, 🐄). Other categories have none yet

## Flashcard session for a subcategory

- Route: `/session/flashcard/:categoryId` with an optional `sub` query parameter
- With `sub`, the pass contains only the category's words that carry that tag, shuffled like any pass (see [Session order](first-run.md#session-order))
- An unknown `sub`, or one with no words, falls back to the whole category
- Changing `sub` starts from the first card, like changing the category
- The word's emoji fallback is still the category emoji

## Tests

- Renders a masthead outside the grid: an `h1` named "Chinese Words I Know", the logo with the relative `assets/images/logo/logo.png` source, and no `nav` or `role="navigation"`
- Every `<img>` in a template, the logo included, has the `word-image` class
- Renders the grid with Start Now first, then Categories. No category tile shows until Categories is open, and then every category is a tile in it. No tab or menu role
- Categories reports `aria-expanded`, closes when pressed again and on `Escape`; `Escape` in a sub menu closes only the sub menu
- A category without subcategories navigates to its flashcards when pressed
- A category with subcategories expands (All plus each subcategory), reports `aria-expanded`, closes when pressed again and on `Escape`, and only one is open at a time
- Sub-tile links carry the right route and `sub` parameter
- The flashcard session filters by `sub` and falls back to the whole category for an unknown `sub`
- The grid classes give 2, 4, 6 and 8 columns at the breakpoints above, and every tile declares a 44px minimum height
- Content validation rejects a subcategory whose tag no word carries
