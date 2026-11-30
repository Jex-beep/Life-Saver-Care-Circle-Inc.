# Life Saver — Project Setup & Plan Log

**Project:** Life Saver Medical Services / Yakap Clinics website
**Repo:** `github.com/Jex-beep/Life-Saver-Care-Circle-Inc.` (monorepo)
**Last updated:** 2026-07-26
**Purpose:** Single reference for the current system, what's planned (SEO + analytics), and how it maps to AWS + GoDaddy deployment.

---

## ⚠️ Status update — 2026-11-28 (read this first)

The deployment no longer matches the plan in sections 1 and 4 below. What's actually running:

| Part | Then (plan below) | Now |
|---|---|---|
| Database | Supabase | **AWS RDS** (PostgreSQL), connected with `pg` over SSL |
| API | AWS App Runner / Fargate (planned) | **Render**: `life-saver-care-circle-inc-a6qd.onrender.com` |
| Website | S3 + CloudFront (planned) | **GoDaddy** hosting (Apache), `lscarecircle.com.ph` |
| Staff roles | branch / super | **super / manager / handler** (migration 004) |
| New features | — | Per-branch medicine stock, stock history, exact map locations |

Latest commit `c992740` ("Render Fixes") moved the API to a **new Render service** (`-a6qd`). **On 2026-11-28 that API returned 502 on every request, so the live site's booking, ordering, tracking, and staff login were not working.** The old address returns 404. Check the new service's Render logs, environment variables (`RDS_*`, `JWT_SECRET`), root directory (`server`), and the RDS security group (allow the new service's outbound IPs).

Full current details: `docs/SOURCE-CODE-DOCUMENTATION.md`.

---

## 1. Current Setup (as-is)

### Repository layout (monorepo)
```
/                     Frontend (React + Vite SPA)
├── src/              React app source
├── public/           Static assets (logo, images, favicon)
├── index.html        SPA entry (single static <head> for whole site)
├── vite.config.js
├── server/           Backend API
│   ├── src/index.js  Express entry
│   ├── src/routes/   API routes
│   ├── src/auth.js   JWT admin auth
│   ├── src/supabase.js
│   └── scripts/seed-admins.js
└── supabase/         Database
    ├── schema.sql
    ├── migration-002-capacity-blocks.sql
    └── migration-003-announcements.sql
```

### Tech stack
| Layer | Stack |
|---|---|
| Frontend | React 19, Vite 8, React Router 7, oxlint. Libs: `motion`, `animejs`, `ogl` (Aurora). |
| Backend | Node + Express 5 (ESM). `@supabase/supabase-js`, `bcryptjs`, `jsonwebtoken`, `cors`, `dotenv`. |
| Database | Supabase (managed Postgres). |
| Auth | Token-based (JWT) admin login; passwords hashed with bcrypt. Admin accounts seeded via `seed-admins.js`. |

### Key architecture facts
- **Client-rendered SPA** — content is rendered in the browser via JavaScript. One static `<title>`/meta in `index.html` for the whole site.
- **No-scroll "Pager"** — each route shows full-viewport pages navigated in-place (Next/Back). Sub-pages (Services, Mission, Values…) live **under one URL** — they are in the DOM but not individually addressable.
- **Frontend → backend via relative `/api`** — expects the API served on the **same origin** (so the host must route `/api/*` to the backend).
- **`STATIC_MODE` flag** (`src/config.js`): `true` = self-contained informational site (no backend needed); `false` = full system (live booking, pharmacy ordering, reference tracking, admin). **Currently `false`.**
- **Secrets:** `.env` and `server/.env` are gitignored (only `server/.env.example` is committed). No secrets leaked. ✅

### Public routes / features
| Route | Content |
|---|---|
| `/` | Hero, Services, About summary, News (backend-driven), Contact form |
| `/about` | Cover, Story, Vision, Mission, Core Values (L.I.F.E.), In the Field, Contact |
| `/branches` | "Yakap Clinic" finder with **type dropdown** (Yakap Clinics / Pharmacies / AnimalBite Centers), "Use My Location", Google Maps |
| `/pharmacy` | Program info (static) / full ordering (full mode) |
| `/book`, `/track`, `/admin` | Full-mode only (booking wizard, reference tracking, admin dashboard) |

---

## 2. Recent Work (change log)

Changes completed and pushed to `master`:
- **Navbar** — semi-opaque frosted bar so links/logo stay readable over any hero image.
- **Branches** — renamed to "Yakap Clinic" with a **facility-type dropdown** (Yakap / Pharmacy / AnimalBite); AnimalBite shows a "coming soon" empty state until data exists.
- **About** — Core Values switched to the branded **L.I.F.E.** set; removed the cover stats bar; content nudged up slightly.
- **Contact / form pages** — fixed top spacing so they no longer sit under the navbar (marked `scroll: true`).
- **News & Announcements** — grid now centers cards (1–4) instead of stretching/off-centering.
- **Hero** — crossfade ghosting fix + glass text panel + navbar-veil removal (images reverted to original per request).
- **Reverts** — `STATIC_MODE` restored to `false`; hero test images restored to originals.
- **Mobile** — `mobile.css` + logo/icon updates (pulled from remote).

---

## 3. Planned Work — SEO + Analytics

SEO will be built on a dedicated branch (**`feature/seo`**) and merged only after the build is verified.

### Layer 1 — On-page SEO (code, no infra needed)
| Item | What's added / changed |
|---|---|
| Per-route head tags | Add `react-helmet-async`; unique `<title>`, meta description, canonical, Open Graph/Twitter per route. |
| Structured data (JSON-LD) | `MedicalOrganization` (network), `MedicalClinic`/`LocalBusiness` **per branch**, `BreadcrumbList`, `FAQPage`. *(Needs real branch addresses/phones.)* |
| Crawler files | Add `public/robots.txt` + `public/sitemap.xml`. `noindex` the app routes (`/book`, `/track`, `/admin`). |
| Semantic/a11y | One `<h1>` per route, heading order, image `alt`, descriptive links. |
| Core Web Vitals | Compress/lazy-load hero images; code-split heavy animation libs. |
| Location/service pages | Structured branch + service content targeting "service + city + brand" queries. |

### Layer 2 — Make it crawlable (tech-stack change)
- SPA is client-rendered → add **build-time prerendering / SSG** (`vite-react-ssg` or a prerender plugin) so `npm run build` emits static HTML per route with meta baked in.
- **Wrinkle:** with `STATIC_MODE=false`, Branches/Pharmacy fetch from the API at runtime → a build-time prerender would capture empty branch data. Fix: prerender the public branch directory using the **static `BRANCHES` data**, keep live booking client-side; or fetch branch data from Supabase at build.
- **Pager caveat:** sub-pages share one URL; to rank them individually they'd need real routes (optional, larger change).

### Google Analytics (GA4) — new integration
| Added | Detail |
|---|---|
| `src/analytics.js` | gtag init, loaded **production-only**, gated by env var. |
| `VITE_GA_ID` env var | Measurement ID (`G-XXXX`) in `.env`/`.env.example`; set at deploy. Code ships **dormant until the ID is set**. |
| SPA route tracking | React Router `useLocation` hook → `page_view` on every in-app navigation (GA4 auto-tracking misses these). |
| Custom events (optional) | Contact submit, Book click, branch select, "Use My Location". |
| Consent + privacy | Cookie-consent banner + **privacy policy page/route** (PH Data Privacy Act). |

### Google Business Profile (GBP) — readiness (alignment, not a code "connection")
- Per-branch `LocalBusiness`/`MedicalClinic` JSON-LD + consistent **NAP** on branch pages/footer.
- Maps embed + "Open in Google Maps" (already present in `BranchFinder`).
- On GBP side (no code): verify each branch, set website link to the branch page.
- **Optional** — display Google reviews on-site via **Places API** (needs an API key restricted by HTTP referrer, not a server secret).

---

## 4. Deployment Plan (AWS + GoDaddy)

### AWS services
| Concern | Service | Notes |
|---|---|---|
| Static frontend | **S3 + CloudFront** | Upload `dist/` (prerendered HTML per route). SPA fallback (404 → index.html). Serve `sitemap.xml`/`robots.txt` from root. |
| Backend API | **App Runner** (simplest) or **ECS Fargate** | Containerize `server/` (`node src/index.js`); CloudFront routes `/api/*` here. |
| Container registry | **ECR** | Backend image storage. |
| TLS / HTTPS | **ACM** | Cert in `us-east-1` for CloudFront. **Required for SEO.** |
| Secrets | **Secrets Manager** (or SSM) | Supabase URL/key, JWT secret — injected as env vars. Never in the image. |
| Logs/monitoring | **CloudWatch** | Backend logs + alarms. |
| DNS (recommended) | **Route 53** | ALIAS → CloudFront; clean apex-domain handling. |
| Database | **Supabase** (kept) | Or migrate `supabase/*.sql` to RDS Postgres if all-AWS is required. |
| One-time | run `server/scripts/seed-admins.js` | Creates admin logins against the target DB. |

### GoDaddy (domain registrar) — two DNS options
- **Option A — keep DNS at GoDaddy:** `CNAME` `www` → CloudFront domain; forward root → `www`. Add ACM-validation `CNAME` + Search Console `TXT` here.
- **Option B — move DNS to Route 53 (recommended):** point GoDaddy **nameservers** to Route 53; use Route 53 **ALIAS** → CloudFront. GoDaddy stays only the registrar.

### DNS records that will be needed
| Record | Purpose |
|---|---|
| ALIAS/CNAME → CloudFront | Serve the site at the domain |
| ACM validation CNAME | Issue/validate the SSL cert |
| Search Console TXT | Verify domain ownership |
| Canonical redirect | Pick `www` vs non-`www`; 301 the other (CloudFront function) |

### Build/config changes for deploy
- `npm run build` gains the **prerender/SSG** step.
- Env vars set in deploy: `VITE_GA_ID`, backend Supabase/JWT vars (Secrets Manager), optional Places API key.
- `STATIC_MODE` must be **`false`** on the deployed build to use the live backend.
- If a CSP is added, allow `googletagmanager.com`, `google-analytics.com`, `maps.googleapis.com`.

---

## 5. What Will Change / Be Added — summary

**New packages:** `react-helmet-async`, an SSG/prerender tool (e.g. `vite-react-ssg`), optional `vite-plugin-sitemap`.
**New files:** `src/analytics.js`, cookie-consent component, privacy-policy page, `public/robots.txt`, `public/sitemap.xml`, per-branch JSON-LD (data-driven).
**Changed files:** `index.html` (base meta), `App.jsx` (HelmetProvider + router analytics hook), route components (per-route Helmet), `.env`/`.env.example` (`VITE_GA_ID`, optional Places key), build script.
**Infra added:** S3, CloudFront, ACM, App Runner/Fargate, ECR, Secrets Manager, CloudWatch, (Route 53). Supabase unchanged.

---

## 6. Open Items — needed from client / decisions

- [ ] **Branch addresses + phone numbers** (13 branches) — required for accurate map pins + LocalBusiness schema.
- [ ] **AnimalBite Centers** — which branches (if any) to tag.
- [ ] **About page background** — chosen "better picture".
- [ ] **Domain name** + registrar access (GoDaddy) for DNS.
- [ ] **GA4 Measurement ID** (`G-XXXX`).
- [ ] **Google Business Profile** — set up/verify per branch (client-side task).
- [ ] Decision: **Supabase vs RDS**; **App Runner vs Fargate**; **DNS at GoDaddy vs Route 53**.

---

## 7. Traffic Strategy (how users are found — not blog-dependent)

Ranked by impact for a local PH healthcare business:
1. **Google Business Profile + Maps** (free; biggest local lever) — per branch.
2. **Facebook** (huge in PH) — page + announcements link to the site.
3. **Branded / direct search** — own the brand SERP once indexed.
4. **Directories & citations** — PhilHealth provider lists, consistent NAP.
5. **Offline → online** — QR codes on signage / mobile-clinic events.
6. **Paid ads** (optional) — Google/Facebook for instant traffic while organic ramps.

**Expectations:** GBP + Facebook + branded search = fast wins (days–weeks); organic web ranking = 3–6 month build. A blog is optional and only worth it if maintained.
