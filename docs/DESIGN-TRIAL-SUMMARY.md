# Design Trial — Before & After

**Date:** 2026-11-30
**Status:** local only, **not committed** (10 files changed, 2 new)
**Based on:** `docs/DESIGN-AUDIT.md`, applying the "change only what's necessary" rule
**Undo everything:** `git restore .`, then delete `.env.live` and `docs/DESIGN-TRIAL-SUMMARY.md`. The audit doc can stay.
**Preview with real data:** `npm run dev:live`, then open the local URL it prints

> The navbar clearance fix and the inquiries feature were committed **before** this trial, so they aren't part of it.

---

## 1. Contact Us (last panel on every page)

| | Before | After |
|---|---|---|
| Contact methods | 4 separate rounded boxes, each numbered "01 / 02 / 03" | One plain list with thin divider lines, no numbers |
| Clinic hours | Dark navy box | A normal row in the list, with an orange "CLINIC HOURS" label |
| Form intro text | *"Use this layout for appointments, pharmacy questions, and branch inquiries."* (a leftover note to a designer) | *"Questions about appointments, medicines, or a branch? Leave your number and our care desk will call or text you back."* |
| "Response queue" link | Linked to Track, but form messages can't be tracked | Removed |
| Hover on a contact | The whole box lifted with a shadow | The number, email or page name underlines |
| Space under the navbar | About 7px; the content touched the bar | 27px |
| Column alignment | The left list started higher than the form | "Call the care desk" lines up with "Send a request" |

**Kept:** the icons, the form and its box, the reason options, the buttons, and the dark "Track a booking" banner.
**Fixed along the way:** an old rule forced the hours title to white with `!important`. On the new light background it would have been invisible.

## 2. Branch names in lists

| | Before | After |
|---|---|---|
| Branches finder list | "Life Saver Medical Services - Zabarte" on every row | "Zabarte" (the full name shows on hover) |
| Book: branch cards | Same long name on every card | Short name |
| Pharmacy: branch dropdown | "Life Saver Pharmacy - Taguig — Taguig" | "Taguig — Taguig" |

**The full official name still shows** in the selected-branch heading, booking and order summaries, confirmations, Track results and the admin console. This is display only; data and the API are unchanged. Tested on all 13 real branch names.

## 3. Pharmacy: Order Medicines

| | Before | After |
|---|---|---|
| Before choosing a branch | 8 identical faded "Pick a branch" buttons, one per card | One orange line under the dropdown: *"Choose a pharmacy branch first. Prices and stock depend on the branch."* Cards show no button. |
| After choosing a branch | Add / Out of stock | Same: Add / Out of stock (unchanged) |
| Prescription tag | Pill-shaped "RX REQUIRED" badge | Plain small orange "RX REQUIRED" text |
| Card icon | The same pill icon tile on all 8 cards | Removed |
| Card hover | Card lifted 4px with a big shadow (looked clickable, but only the button is) | The border colour changes, with no lift |

## 4. About panels on short screens (e.g. a 1366×640 laptop)

| | Before | After |
|---|---|---|
| "Our Mission", "In the Field" | Content taller than the screen spilled **upward** under the navbar, and the bottom was cut off with no way to scroll | They start below the navbar. If they still don't fit, the panel scrolls. |
| On a big monitor (1920×960) | Centered | Still centered (no visible change) |
| About text panels on desktop | Hidden double spacing: 96px from the page **and** 96px from the section | One 96px gap. The old section padding was a workaround for the navbar bug and is now off on desktop. Phones are unchanged. |

**How:** `justify-content: safe center` centers content that fits and top-aligns content that doesn't.

## 5. Developer tooling (no effect on the live site)

| | Before | After |
|---|---|---|
| Seeing real data locally | Impossible: the local site needed the API on your PC, which can't reach RDS | `npm run dev:live` uses the live Render API through the dev proxy |

⚠️ In `dev:live`, anything you **submit** (a booking, order or contact message) goes to the **live database**. Browsing is safe.

---

## Checks run

- `npm run build` passes. Lint is clean on every changed file; the two remaining warnings are old ones in `Home.jsx`.
- Every page and panel (Home, About, Branches, Pharmacy, Book, Track, Contact) measured at **1920×960** and **1366×640**: no content under the navbar, nothing cut off, and photo sections still full-width.
- Phone (375×812): About panels grow to fit their content, with no scroll-inside-scroll, and the mobile spacing is unchanged.
- Pharmacy checked with real medicines: the hint shows, the buttons are hidden until a branch is picked, and Add / Out of stock work after picking one.

## Files

| File | What changed |
|---|---|
| `src/components/FooterPage.jsx` | Contact list markup, new form text, removed numbers and link |
| `src/pages.css` | Contact list styles, scroll-page navbar gap, Rx label, Pharmacy hint, About desktop padding |
| `src/senior-ui.css` | `safe center`, About panels may scroll, Pharmacy cards don't lift |
| `src/data/branches.js` | New `shortBranchName()` helper |
| `src/components/BranchFinder.jsx`, `src/pages/Book.jsx`, `src/pages/Pharmacy.jsx` | Use short names in lists; Pharmacy hint, Rx label and buttons |
| `vite.config.js`, `package.json`, `.env.live`, `.claude/launch.json` | `dev:live` mode |
| `docs/DESIGN-AUDIT.md` | The audit |

## Not done (on purpose)

- **Hero headline and glass panel:** the headline text is Ma'am Julie's call.
- **Site-wide cleanup of corners, shadows and pills:** it touches every page, so better after the Dec 4 demo.
- **The "Track a booking" banner overlapping the page dots** on short screens: left as is, by your call.
- **Unused imports** (`CalendarIcon` in FooterPage, `CheckIcon` / `FACILITIES` in Home): old ones, outside this trial.

---

## 6. Small polish pass (after the TikTok "design hacks" review)

| Hack | Result |
|---|---|
| Dynamic viewport (`dvh`) | **Already in place.** The pager uses `100dvh` (`pages.css`), and phones use `100dvh` (`mobile.css`). No change needed. |
| Concentric radius | **Already fine.** A scan of every page found no rounded box nested too tightly inside another. The only flags were round radio dots, which are circles on purpose. |
| Alpha borders | `--border` `#dedeee` → `rgba(40,44,110,.15)`, `--border-strong` `#c4c4de` → `rgba(40,44,110,.28)`. On white they look the same. On tinted panels they now blend in instead of sitting on top as a flat grey. Still 2px thick. |
| Matched icon weight | Shared icon line width `2` → `2.25` (`Icons.jsx`), closer to the bold (700) text next to them. The pager and menu arrows were already `2.5`. |

Skipped on purpose: textures, halftone, dithering, distortion and iridescent effects. They hurt readability for older visitors.
| Paper grain (test) | A faint navy noise layer behind all pages (`body::before` in `senior-ui.css`, opacity `0.1`). Photos and white cards cover it, so it only shows in the open background. To remove it, delete section "11b" in `senior-ui.css`. |
