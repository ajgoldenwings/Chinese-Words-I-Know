# Product

Chinese Words I Know helps a parent and a young child (around age 3) learn Mandarin words together. The full spec is in `.kiro/specs/chinese-words-i-know/` (`requirements.md`, `design.md`, `tasks.md`). Read it before changing behavior.

## Rules for any UI change

- A learning session shows a full-screen image and the word, with a small, faint back button. The only other controls are the ones the session needs: the flashcard ✓ and ✗ buttons, and in Listen + Tap the Next button and an optional medium-sized Repeat button at the bottom.
- The home screen is a responsive bento grid (2, 4, 6, 8 columns by width): one large Start Now tile, category tiles, and Listen & Tap and My Words tiles, plus a faint settings gear. A category with subcategories expands in place to show them. No navigation bar, tab bar, or menu. See `ux/home-bento.md`.
- Complexity stays hidden. Settings are individual boolean flags that appear only in the settings panel. Learning settings are grouped by session type (Flashcard, Listen + Tap) on drill-down pages under Learning Settings.
- Every tap target is at least 44×44pt, even when it looks smaller.
- No text can be selected or highlighted, except inside form fields. Sizes are in `rem`, and the root size grows with the screen width up to the `2xl` breakpoint (never below 100%). See `ux/accessibility.md`.
- Nothing times out or advances on its own. The child sets the pace.
- Never show a raw error or stack trace in a session. Error text is plain language written for a parent.
- Never signal right or wrong by color alone. Add a shape or motion change.
- Flashcard audio is on by default but optional. Listen + Tap sound always plays; its Audio setting only shows a Repeat button. Every screen must work with no audio file and no image file: show the English word as the prompt, and the category emoji in place of the image.
- The language is Mandarin in simplified characters. Pinyin and characters are off by default, and set separately per session type. Pinyin is shown for a word as a fallback when that word would otherwise give the learner no Chinese.
