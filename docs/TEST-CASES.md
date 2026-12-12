# Life Saver Care Circle — Test Cases

Live site: https://lscarecircle.com.ph · API: Render · Database: AWS RDS
Last run: Dec 4, 2026 (read-only — nothing saved, no emails)

**Who ran it:** Claude = ran it · Not run (Claude) = Claude can, hasn't yet · Needs OK = writes to live DB · You = needs your login/phone · Local = full test on localhost

## 1. Public pages

| Test case | Who ran | Expected result | Findings | Supposed fix |
|---|---|---|---|---|
| 1.1 Open Home, About, Branches, Book, Pharmacy, Track | Claude | Each page loads, no errors | ✅ All load. One console error from `BlurText.jsx:38` | Use `entry.target` instead of `ref.current` in `unobserve` |
| 1.2 Refresh directly on each page | Claude | Page reloads, not a 404 | ❌ `/about` → 403 Forbidden. Others OK | Delete/rename the leftover `about` folder in GoDaddy `public_html` (check its contents first) |
| 1.3 Navbar links + pager arrows | Claude | Go to the right page | ✅ Pass | — |
| 1.4 Phone (375px) + desktop (1280px) | Claude | No sideways scroll, nothing under navbar | ✅ No sideways scroll on any page | — |
| 1.5 Keyboard only (Tab/Enter) | Not run (Claude) | All reachable, focus ring visible | Focus style exists in CSS; not walked through | — |
| 1.6 Contrast + tap sizes | Claude (partial) | AAA text, 52px taps | ✅ Only small targets are hidden radio inputs behind custom dots | — |
| 1.7 Real phone | You | Looks and scrolls right | Not run | — |
| 1.8 Announcements | Claude | Active ones show | ✅ API works; currently none active | — |

## 2. Branches

| Test case | Who ran | Expected result | Findings | Supposed fix |
|---|---|---|---|---|
| 2.1 Branch list loads | Claude | All branches, short names | ✅ 13 branches load | — |
| 2.2 Hover a row | Not run (Claude) | Full name shows | — | — |
| 2.3 Pick a branch | Not run (Claude) | Full name, address, phone, hours | ⚠️ All 13 branches have an **empty address** in the DB | Fill in addresses via Admin → Manage |
| 2.4 Search / filter | Not run (Claude) | List narrows | — | — |
| 2.5 Phone link opens dialer | You | Dialer opens | Not run | — |

## 3. Book an appointment

| Test case | Who ran | Expected result | Findings | Supposed fix |
|---|---|---|---|---|
| 3.1 Branch → service → date → slots | Claude | Slots load | ✅ Slots 08:00 onward load | — |
| 3.2 Closed / full / past days | Claude | Can't be picked | ⚠️ Server uses UTC: midnight–8 AM PH time, **yesterday still shows bookable** | Compute dates in `Asia/Manila` on the server |
| 3.3 Empty / bad fields | Not run (Claude) | Errors, nothing sent | — | — |
| 3.4 Valid booking | Needs OK / Local | Reference number | Not run | — |
| 3.5 Shows in Admin → Bookings | You / Local | Same details | Not run | — |
| 3.6 Slot count drops | Needs OK / Local | Down by one | Not run | — |

## 4. Pharmacy & orders

| Test case | Who ran | Expected result | Findings | Supposed fix |
|---|---|---|---|---|
| 4.1 No branch picked | Not run (Claude) | Orange line, no Add buttons | Verified locally during design trial, not on live | — |
| 4.2 Pick a branch → products | Claude | Products + prices | ✅ 242 products, prices as numbers | — |
| 4.3 Out-of-stock item | Not run (Claude) | Can't add | — | — |
| 4.4 Rx-required items | Not run (Claude) | Label + rule enforced | — | — |
| 4.5 Cart add / qty / remove | Not run (Claude) | Totals correct | — | — |
| 4.6 Place an order | Needs OK / Local | Reference number | Not run | — |
| 4.7 Order in admin, stock drops | You / Local | Matches | Not run | — |

## 5. Track

| Test case | Who ran | Expected result | Findings | Supposed fix |
|---|---|---|---|---|
| 5.1 Fake reference | Claude | Friendly message | ✅ Bad format → explains `LS-BK`/`LS-OR`; unknown → "No booking found" | — |
| 5.2 Real reference | Not run | Shows status | Needs a real reference number | — |
| 5.3 Status change shows | You / Local | New status | Not run | — |

## 6. Contact form

| Test case | Who ran | Expected result | Findings | Supposed fix |
|---|---|---|---|---|
| 6.1 Empty / bad email | Not run (Claude) | Errors, nothing sent | — | — |
| 6.2 Valid message | Needs OK / Local | Success message | Not run | — |
| 6.3 Appears in Admin → Inquiries | You / Local | Same details | Not run | — |
| 6.4 Mark handled / delete | You / Local | Updates / removed | Not run | — |
| 6.5 If 6.2 errors | Claude | Diagnose | — | Likely migration 005 not run on RDS |

## 7. Admin

| Test case | Who ran | Expected result | Findings | Supposed fix |
|---|---|---|---|---|
| 7.1 `/admin` logged out | Not run (Claude) | Shows login | Page loads (200); redirect not checked | — |
| 7.2 Admin API, no / fake token | Claude | Refused (401) | ✅ "Not logged in" / "Session expired" | — |
| 7.3 Wrong password | Claude | Refused | ✅ Refused. ⚠️ No limit on attempts | Add login rate limiting (e.g. 5 tries / min per IP) — later |
| 7.4 Correct login | You / Local | Dashboard | Not run | — |
| 7.5 Branch vs head admin | You / Local | Branch sees only its own | Not run | — |
| 7.6 Each admin page saves | You / Local | Loads and saves | Not run | — |
| 7.7 Inventory adjust | You / Local | Logged + Pharmacy updates | Not run | — |
| 7.8 Log out | You / Local | Blocked after | Not run | — |

## 8. Behind the scenes

| Test case | Who ran | Expected result | Findings | Supposed fix |
|---|---|---|---|---|
| 8.1 Live = latest build | Claude | Same file names | ✅ `index-BccgBxVU.js` matches | — |
| 8.2 API up | Claude | 200 | ✅ 200, fast | — |
| 8.3 Cold start | Claude | Loads within ~60s | ✅ Responded (was awake) | — |
| 8.4 Data in RDS | You | Rows exist | Not run | — |
| 8.5 Source map public | Claude | Not downloadable | ⚠️ `.map` downloadable (flagged, not urgent) | `sourcemap: false` in `vite.config.js:30`, rebuild, delete old `.map` |

---

## What Claude can and can't do

- **Can:** browse and click the live site, check layouts/console, read public API data, confirm admin is locked, run everything on localhost with test accounts, read code/logs to diagnose.
- **Only with your OK each time:** submit a real booking, order or contact message on live (writes a real row; marked "TEST").
- **Can't:** log into the live admin, access RDS or run migrations, upload to GoDaddy or change Render/AWS, test your real phone, send/receive emails or SMS, judge real users' ease of use.

**Proving the contact form works:** you OK it → Claude sends one "TEST" message and checks the reply → you confirm it in Admin → Inquiries and delete it.
