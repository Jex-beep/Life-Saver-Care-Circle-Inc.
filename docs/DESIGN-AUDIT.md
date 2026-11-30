# Design Audit — lscarecircle.com.ph

**Date:** 2026-11-30
**Measured on:** the live site, 1920×960, real data
**Checklist used:** `reduced-vibe-coded-design-reminder.md` (the "Reduced Vibe-Coded Design" reminder)
**Scope:** public pages only (Home, About, Branches, Pharmacy, Book, Track, Contact). The admin console is not included.

> **The goal is not "make it minimal".** Most visitors are patients, many of them older (the code has a dedicated `senior-ui.css`). Large type, big buttons and high contrast are **deliberate and stay**. This audit targets decoration that adds noise, not size or readability.

---

## Summary

| Area | Score (0–10) | One-line verdict |
|---|---|---|
| Cards and containers | 3 | Almost everything is a rounded box, often a box inside a box |
| Pills and badges | 4 | Pill shapes used for buttons, tags, captions and chips alike |
| Visual effects | 5 | Glass panels, blur, gradients and entrance animations on ordinary content |
| Typography | 6 | One good typeface (Figtree), readable sizes, but type rarely carries hierarchy alone |
| Section variety | 5 | Many pages repeat eyebrow → heading → subtitle → card grid |
| Copy | 5 | Mostly specific, with a few generic lines and one leftover placeholder |
| Visual system consistency | 5 | Tokens exist but are bypassed by ~15 one-off radius values |
| Content-first | 7 | The real content (branches, medicines, booking) is front and center |

**Overall: 5 / 10.** The structure is sound and the content is real. The problem is mostly a layer of decoration on top. That's good news: removing decoration is cheaper and less risky than restructuring.

---

## 1. Measured numbers

### Rounded boxes and pills per page (elements with a visible background, border or shadow and a radius of 8px or more)

| Page / panel | Rounded boxes | Pills | Shadows |
|---|---|---|---|
| **Contact Us** (last panel of every route) | **25** | 3 | 2 |
| Pharmacy: Order Medicines | **37** | **18** | 8 |
| Book: choose a branch | 26 | 14 | 0 |
| Branches: finder | 18 | 3 | 4 |
| Home: Services | 9 | 1 | 3 |
| Home: hero | 5 | 4 | 2 |
| About: Core Values | 4 | 0 | 0 |
| Home: About summary | **0** | 0 | 0 |

### Across the stylesheets (`App.css`, `pages.css`, `senior-ui.css`, `mobile.css`, `index.css`)

| Pattern | Count |
|---|---|
| `border-radius` | 101 |
| …of which `999px` (pill) | 21 |
| …of which one-off values (`10px`, `16px`, `12px`, `6px`, `9px`, `8px`, `22px`) instead of the `--radius-*` tokens | **15** |
| `box-shadow` | 54 |
| `backdrop-filter` (glass / blur) | 10 |
| gradients | 16 |
| `transition` / `transform` | 49 / 56 |

---

## 2. Findings by page

### Contact Us — `src/components/FooterPage.jsx`, `.fpage2` / `.cm-*` in `pages.css`
**Highest priority. It appears on every route, so it is the most-seen screen after the hero.**
- **25 rounded boxes on one screen.** Three contact cards, a dark hours card, a form card, a rounded "reason" option for each reason, and a dark "Track" banner. *(§1 "every section a separate card", §6)*
- **Template-style numbering: "01 / 02 / 03"** on the contact cards, plus an icon on each. The numbers don't mean anything: there's no order to "Call, Email, Facebook". *(§2 "random icons used as decoration")*
- **Leftover placeholder copy:** the form says *"Use this layout for appointments, pharmacy questions, and branch inquiries."* "Use this layout" is a note to a designer, not to a patient. *(§7)*
- **"Response queue" link** goes to `/track`, but form messages never get a reference number, so there is nothing to track there.
- A second dark banner ("Track a booking or pharmacy request…") repeats the Track link already in the navbar.

**Direction:** a plain two-column layout. On the left, a simple typographic list: the phone number large, then email, then Facebook, then hours as one line. On the right, the form as the **one** framed element on the screen. Drop the numbers, most icons and the banner.

### Pharmacy: Order Medicines — `src/pages/Pharmacy.jsx`, `.shop-*`
- **37 boxes and 18 pills on one screen.** Each medicine is a card, with a pill "RX REQUIRED" tag, a pill "Pick a branch" button and a pill category chip, plus pill filter chips. *(§1 "too many pills and badges", "repeated card grids")*
- **Every card has the same disabled-looking salmon button** ("Pick a branch"), repeated 8 times, before a branch is chosen. One clear "Choose a pharmacy branch first" step at the top would replace 8 buttons.
- A product list is a case where grouping **does** help (§6), so cards can stay, but flatter: border **or** shadow, not both, and a smaller radius. Turn "RX REQUIRED" into plain small text ("Prescription needed") instead of a pill.

### Book — `src/pages/Book.jsx`
- **26 boxes and 14 pills.** Each branch card carries pill badges (Yakap / Gamot / Pharmacy) and the branch name repeats "Life Saver Medical Services –" every time. *(§5, §8)*
- **Direction:** a list, not a card grid. Show the short branch name ("Zabarte") large, the city under it, and the badges as plain text.

### Branches finder — `src/components/BranchFinder.jsx`
- Reasonable. The list plus map layout fits the job. 18 boxes come mostly from the list items.
- The repeated "Life Saver Medical Services –" prefix takes up most of every row. Show "Zabarte" and let the page heading say whose branches these are.
- **Content gap (not design):** every branch has an empty address, phone and coordinates, so "Use My Location" can't rank by real distance yet.

### Home: hero — `src/pages/Home.jsx`, `.hp-hero`
- **Frosted glass panel over a photo** plus a blurred navbar on top of it: two glass layers stacked. *(§1 "generic glassmorphism", §3)*
- Headline "Quality Care for You & Your Family" could belong to any clinic in the country. *(§7)* A specific line works better, e.g. naming PhilHealth Yakap, the 13 branches, or the regions served.

### Home: Services — `.svc-page-wrap`
- Service cards over a full-bleed photo: cards stacked on a busy background. Fine as a showcase, but it is the third "cards over photo" treatment in a row.

### Home: About summary — `.ab-home`
- **The best-composed panel on the site:** 0 boxes, 0 pills, 0 shadows. Text plus a photo, with type doing the work. **Use it as the reference for the rest.**

### About — `src/pages/About.jsx`
- Cover and Vision are full-bleed photo statements: strong, keep them.
- Core Values (L.I.F.E.) as 4 boxes: acceptable, but the letters themselves could carry the layout (a large L, I, F, E with text beside each), with no boxes needed. *(§4 "typography should do more work")*
- "Care that reaches every community" and "Care should feel organized, local, and human." are general. "Est. 20+ years" is specific and good.
- **Known issue:** on short laptop screens (around 1366×640) one About panel is taller than the screen and its header slides under the navbar.

### Track — `src/pages/Track.jsx`
- Clean: 2 boxes, a clear heading, and copy that names the reference formats (LS-BK…). No changes needed.

---

## 3. Site-wide

1. **One radius scale.** Use only `--radius-sm`, `--radius-md`, `--radius-lg` and a pill radius, and only for real buttons. Replace the 15 one-off values.
2. **Pill shape means "button" only.** Tags and badges become plain small text or a square tag.
3. **Shadow or border, never both.** Cut the 54 shadows down to the few things that actually float: the navbar, menus and modals.
4. **Fewer glass layers.** Keep the navbar blur (it does a job over photos). Drop the glass on the hero text panel, or make it solid.
5. **Entrance animations on content.** Stagger animations on ordinary lists add motion without meaning. *(§3)* Keep transitions that show a change of state.
6. **Shorten the branch names in the UI.** "Life Saver Medical Services –" on every row is the biggest single source of visual noise in the lists.

---

## 4. What to keep

- Big, readable type and large tap targets (`senior-ui.css`). This is the right call for the audience.
- The full-viewport pager. It is distinctive, and not a template layout.
- Full-bleed photo statements on the Home hero, About cover and Vision.
- The Home "About" panel and the Track page as models of restraint.
- Real content everywhere: actual branches, medicines with prices, real booking.

---

## 5. Suggested order of work

| # | Change | Size | Risk |
|---|---|---|---|
| 1 | **Contact Us redesign** (one component, shows on every route) + fix the "Use this layout" copy | Small–medium | Low |
| 2 | Shorten branch names in Finder and Book lists | Small | Low |
| 3 | Pharmacy cards: plain-text Rx tag, a single "choose branch" step instead of 8 buttons | Medium | Low |
| 4 | Radius, shadow and pill cleanup across the CSS | Medium | Medium (touches every page) |
| 5 | Hero: remove the glass panel, write a specific headline | Small (code) + copy decision | Low |
| 6 | Short-screen fit for the About panels | Medium | Low |

Items 1, 2 and 5's copy change are worth showing Ma'am Julie before building, because they change what visitors read, not only how it looks.
