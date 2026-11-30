# Life Saver Medical Services — Source Code Documentation

**System:** Life Saver / Yakap Clinics — Clinic booking, pharmacy ordering, and branch management platform
**Repository:** `github.com/Jex-beep/Life-Saver-Care-Circle-Inc.` (monorepo)
**Document date:** 2026-11-28 (updated for the Render + AWS RDS setup)

---

## 1. System Overview

Life Saver is a web platform for a Philippine primary-care network (PhilHealth "Yakap" clinics and "Gamot" pharmacies). It lets patients find branches, book appointments, order medicines, and track their reference numbers, while branch and super administrators manage operations through an admin console.

The system runs in two modes controlled by one flag (`STATIC_MODE` in `src/config.js`):
- **`true`** — self-contained informational website (no backend/database needed).
- **`false`** — full system with live booking, pharmacy ordering, tracking, and admin (requires the backend + database). **Current setting: `false`.**

---

## 2. Tech Stack (what was used to create the system)

| Layer | Technology | Purpose |
|---|---|---|
| **Frontend** | React 19 | UI component framework |
| | Vite 8 | Build tool + dev server |
| | React Router 7 | Client-side routing |
| | `motion`, `animejs`, `ogl` | Animations / visual effects (Aurora) |
| **Backend** | Node.js + Express 5 (ESM) | REST API server |
| | `jsonwebtoken` | Admin login tokens (JWT) |
| | `bcryptjs` | Password hashing |
| | `cors`, `dotenv` | Cross-origin handling, env config |
| | `express-rate-limit` | Limits login attempts (10 per 15 min per IP) |
| **Database** | AWS RDS (PostgreSQL) | Data storage |
| | `pg` (node-postgres) | DB client, connects over verified SSL (`global-bundle.pem`) |
| **Tooling** | oxlint | Linting |
| | Git + GitHub | Version control |
| | npm | Package management |
| | AI-assisted development (Claude Code) | Development assistance |

---

## 3. System Architecture & Structure

### 3.1 Repository structure (monorepo)
```
/                          Frontend (React + Vite SPA)
├── index.html             SPA entry
├── vite.config.js         Vite config (dev proxy /api → backend)
├── src/
│   ├── config.js          STATIC_MODE flag
│   ├── api.js             Frontend API client (fetch wrapper, admin auth)
│   ├── App.jsx            Routes + providers
│   ├── pages/             Route pages (Home, About, Branches, Pharmacy, Book, Track, admin)
│   ├── components/        Navbar, Pager, BranchFinder, FooterPage, Icons, etc.
│   ├── data/branches.js   Static branch list (used when STATIC_MODE = true)
│   ├── *.css              App/pages/mobile/senior-ui styles
│
├── public/                Static assets (logo, images)
│
├── .env.production        VITE_API_URL — the live API address baked into the build
├── public/.htaccess       Apache rule: send every path to index.html (React Router)
│
├── server/                Backend API
│   ├── src/index.js       Express app entry (PORT 4000), CORS allow-list, login rate limit
│   ├── src/db.js          PostgreSQL pool for AWS RDS (SSL), exits early if config is missing
│   ├── src/auth.js        JWT sign/verify + role checks (super / manager / handler)
│   ├── src/helpers.js     Reference generator, slot builders, date/time utils
│   ├── src/maps.js        Reads a pasted Google Maps embed → map URL + latitude/longitude
│   ├── src/routes/
│   │   ├── public.js      Public endpoints (no login)
│   │   └── admin.js       Staff endpoints (JWT-protected)
│   ├── global-bundle.pem  AWS RDS certificate bundle (needed for SSL)
│   └── scripts/
│       ├── run-migrations.js   Applies the migration files to RDS
│       └── seed-admins.js      Creates the first staff accounts (hashed passwords)
│
└── supabase/              Database SQL (folder name kept from before the RDS move)
    ├── schema.sql                          Core tables + seed data
    ├── migration-002-capacity-blocks.sql
    ├── migration-003-announcements.sql
    └── migration-004-inventory-roles-maps.sql   Staff roles, branch maps, medicine stock
```

### 3.2 Data flow
```
Browser ──▶ lscarecircle.com.ph (GoDaddy, static React build)
   │
   └── fetch https://<render-api>/api/* ──▶ Express on Render ──SSL──▶ AWS RDS (PostgreSQL)
Staff console ── /api/admin/* + Bearer JWT ──▶ Express (role checks) ──▶ AWS RDS
```
- The website and the API live on **different addresses**. The build reads the API address from `VITE_API_URL` in `.env.production`; in local development Vite proxies `/api` to `localhost:4000`.
- The API only accepts browser requests from `lscarecircle.com.ph`, `www.lscarecircle.com.ph`, and `localhost:5173` (CORS allow-list in `server/src/index.js`).
- `server/src/db.js` converts Postgres `bigint` and `numeric` values back into JavaScript numbers, because the `pg` driver returns them as text by default.

---

## 4. Parameters

### 4.1 Backend environment variables (`server/.env`)
| Parameter | Description | Example |
|---|---|---|
| `RDS_HOST` | AWS RDS endpoint | `your-db.xxxx.ap-southeast-1.rds.amazonaws.com` |
| `RDS_PORT` | Database port | `5432` |
| `RDS_DATABASE` | Database name | `postgres` |
| `RDS_USER` | Database user | `your-username` |
| `RDS_PASSWORD` | Database password (secret) | — |
| `JWT_SECRET` | Long random string used to sign staff login tokens | `a-long-random-string` |
| `PORT` | Backend port | `4000` |

On Render these are set in the service's **Environment** tab, not in a file. If any `RDS_*` value is missing, or `global-bundle.pem` is not in the folder the server starts from, the server stops right away.

### 4.2 Frontend parameters
| Parameter | Location | Description |
|---|---|---|
| `VITE_API_URL` | `.env.production` | Address of the live API. Currently `https://life-saver-care-circle-inc-a6qd.onrender.com` |
| `STATIC_MODE` | `src/config.js` | `true` = informational only; `false` = full system (current) |
| `VITE_GA_ID` *(planned)* | `.env` | Google Analytics 4 Measurement ID (SEO phase) |

### 4.3 Reference-number format
- Bookings: `LS-BK-XXXXXX`
- Orders: `LS-OR-XXXXXX`
(Generated by `makeReference()` in `server/src/helpers.js`; used for public tracking.)

---

## 5. Database Design

**Engine:** PostgreSQL on AWS RDS. **Tables:** 11. Row Level Security is switched on for every table; only the backend's database user reads and writes data.

### 5.1 Entity relationships
```
branches 1───∞ admins            (admins.branch_id → branches.id; null = corporate admin)
branches 1───∞ branch_schedules  (weekly hours per weekday)
branches 1───∞ capacity_blocks   (date-specific session limits)
branches 1───∞ bookings          (bookings.branch_id → branches.id)
branches 1───∞ orders            (orders.branch_id → branches.id)
branches 1───∞ branch_inventory  ∞───1 products   (stock of each medicine per branch)
branches 1───∞ stock_movements   ∞───1 products   (history of every stock change)
admins   1───∞ stock_movements   (who made the change)
services 1───∞ bookings          (bookings.service_id → services.id)
announcements (standalone; posted by corporate admin)
```

### 5.2 Stored function
`adjust_stock(branch, product, change, reason, …)` changes a branch's stock and writes the history row in one step. This stops two sales made at the same moment from both taking the last item. It refuses the change with `MEDICINE_NOT_STOCKED` if the branch doesn't carry the medicine, or `INSUFFICIENT_STOCK` if stock would go below zero.

---

## 6. Description of Tables

### `branches` — clinic / pharmacy locations
| Column | Type | Notes |
|---|---|---|
| id | bigint PK | identity |
| name | text | facility name |
| target_client | text | `Yakap only` \| `Yakap and Gamot - Owned` \| `Drug Store - Stand Alone` |
| engagement | text | e.g. `Corporate-managed` |
| area, province, city | text | location |
| address, phone | text | contact (may be blank) |
| is_active | boolean | show/hide |
| gcash_number, qr_image_url | text | per-branch online payment info |
| map_embed_src | text | Google Maps embed link (migration 004) |
| latitude, longitude | numeric(10,7) | exact map position, used for "Use My Location" (migration 004) |
| created_at | timestamptz | |

### `admins` — staff accounts
| Column | Type | Notes |
|---|---|---|
| id | bigint PK | |
| username | text unique | login |
| password_hash | text | bcrypt hash |
| display_name | text | |
| role | text | `super` (corporate) \| `manager` \| `handler` (migration 004) |
| branch_id | bigint FK→branches | null for super admin |
| is_active | boolean | |

### `services` — bookable services
| Column | Type | Notes |
|---|---|---|
| id | bigint PK | |
| name, description | text | |
| duration_min | integer | visit length |
| is_active | boolean | |
| sort_order | integer | display order |

### `branch_schedules` — weekly hours per branch
| Column | Type | Notes |
|---|---|---|
| id | bigint PK | |
| branch_id | bigint FK→branches | |
| weekday | integer 0–6 | 0 = Sunday |
| open_time, close_time | time | |
| slot_minutes | integer | slot length |
| capacity | integer | bookings allowed per slot |
| is_open | boolean | |
| | | unique (branch_id, weekday) |

### `capacity_blocks` — date-specific session limits (migration 002)
| Column | Type | Notes |
|---|---|---|
| id | bigint PK | |
| branch_id | bigint FK→branches | |
| block_date | date | specific day |
| start_time, end_time | time | session window |
| max_patients | integer ≥0 | 0 = closed window |
| note | text | |
> If a date has blocks, bookings are only accepted inside a block window (until full). If no blocks, the weekly schedule applies. Blocks can also open a normally-closed date.

### `bookings` — appointments
| Column | Type | Notes |
|---|---|---|
| id | bigint PK | |
| reference | text unique | `LS-BK-…` |
| branch_id | bigint FK→branches | |
| service_id | bigint FK→services | |
| booking_date, booking_time | date/time | |
| patient_name, phone | text | required |
| email, philhealth_no, notes | text | optional |
| status | text | `confirmed` \| `completed` \| `cancelled` \| `no_show` |
| | | indexed on (branch, date, time) and (reference) |

### `products` — medicine catalog
| Column | Type | Notes |
|---|---|---|
| id | bigint PK | |
| name, generic_name, description | text | |
| category | text | e.g. Pain Relief, Antibiotics |
| price | numeric(10,2) | |
| requires_rx | boolean | prescription required |
| image_url | text | |
| is_active | boolean | |

### `orders` — pharmacy orders
| Column | Type | Notes |
|---|---|---|
| id | bigint PK | |
| reference | text unique | `LS-OR-…` |
| branch_id | bigint FK→branches | |
| customer_name, phone | text | required |
| email, philhealth_no, notes | text | optional |
| items | jsonb | `[{product_id, name, price, qty}]` (priced server-side) |
| total | numeric(10,2) | recomputed on server |
| payment_method | text | `onsite` \| `online` |
| payment_ref | text | e-wallet ref entered by customer |
| payment_status | text | `unpaid` \| `for_verification` \| `paid` |
| status | text | `placed` \| `preparing` \| `ready` \| `completed` \| `cancelled` |
| | | indexed on (branch, status) and (reference) |

### `announcements` — news (migration 003)
| Column | Type | Notes |
|---|---|---|
| id | bigint PK | |
| title, body | text | |
| category | text | `news` \| `hiring` \| `advisory` |
| is_published | boolean | |
| is_pinned | boolean | one pinned = site-wide bar |
| published_at, created_at | timestamptz | |

### `branch_inventory` — medicine stock per branch (migration 004)
| Column | Type | Notes |
|---|---|---|
| id | bigint PK | |
| branch_id | bigint FK→branches | |
| product_id | bigint FK→products | |
| stock | integer ≥0 | units on hand |
| low_stock_at | integer ≥0 | warning level, default 10 |
| is_available | boolean | hide a medicine without setting stock to 0 |
| updated_at | timestamptz | |
| | | unique (branch_id, product_id) |

### `stock_movements` — stock history (migration 004)
| Column | Type | Notes |
|---|---|---|
| id | bigint PK | |
| branch_id, product_id | bigint FK | |
| delta | integer | +50 delivery, −1 sale |
| stock_after | integer | stock after the change |
| reason | text | `stock_in` \| `walkin_sale` \| `online_order` \| `adjustment` \| `expired` \| `damaged` \| `returned` |
| note | text | |
| order_reference | text | set when a website order caused it |
| admin_id | bigint FK→admins | who made the change |
| created_at | timestamptz | |

---

## 7. Data Sets (seed / reference data)

Seeded by `schema.sql`:
- **13 branches** (Life Saver facility list — NCR/Rizal, Southern Luzon, Visayas).
- **4 default services** — General Consultation, Laboratory Services, Vaccination, Medical Certificate.
- **Default weekly schedule** for every branch — Mon–Sat 08:00–17:00, 30-min slots, capacity 2 (Sunday closed).
- **8 sample medicines** — e.g. Biogesic (Paracetamol), Amoxicillin, Losartan, Cetirizine, Vitamin C.

Seeded by `migration-004`: every pharmacy branch (Dona Imelda, Novaliches, Taguig) gets the medicine catalog at **stock 0**, so staff must record real deliveries.

Reference/enumerated values:
- `target_client`: `Yakap only` / `Yakap and Gamot - Owned` / `Drug Store - Stand Alone`
- `area`: `NCR and Rizal` / `Southern Luzon` / `Visayas Area`
- Status enums as listed per table above.

Admin accounts are **not** seeded in SQL — they are created by `server/scripts/seed-admins.js` so passwords are hashed. (Default logins/credentials: see project README.)

---

## 8. Features

### 8.1 Patient / public side
- **Branch finder** ("Yakap Clinic") — dropdown filter by type (Yakap Clinics / Pharmacies / AnimalBite Centers), "Use My Location" geolocation, and Google Maps.
- **Services listing** — services with durations.
- **Appointment booking** — month availability calendar, per-date slots (respecting weekly schedule + capacity blocks), instant confirmation with an `LS-BK` reference.
- **Pharmacy ordering** — browse medicines, add to cart, choose branch, pay **onsite** or **online** (GCash/QR per branch), server-recomputed totals, `LS-OR` reference.
- **Reference tracking** — look up a booking or order status by reference number.
- **News & Announcements** — published items on the homepage; a pinned item can show site-wide.

### 8.2 Staff side (three roles)
Each branch has two accounts: `branchNmgr` (manager) and `branchNstaff` (handler).
- **Handler** — works the counter: dashboard, **bookings** and **orders** (status + payment checks), **capacity**, and recording **walk-in sales** against stock. Cannot add stock or change branch setup.
- **Manager** — everything a handler does, plus **stock in** deliveries, view **stock at other branches** (to refer patients), edit the **weekly schedule**, and set **branch payment settings** (GCash number, QR image).
- **Corporate admin** (`super`) — sees all 13 branches, plus **announcements** and **Manage System**: branches (including pasting a Google Maps embed for the exact location), services, medicines, and staff accounts.

---

## 9. API Reference (endpoints & parameters)

Base path: `/api`. Admin endpoints require `Authorization: Bearer <token>`.

### Public (`server/src/routes/public.js`)
| Method | Path | Parameters |
|---|---|---|
| GET | `/branches` | — |
| GET | `/services` | — |
| GET | `/branches/:id/availability` | query: `year`, `month` (1–12) |
| GET | `/branches/:id/slots` | query: `date` (YYYY-MM-DD) |
| POST | `/bookings` | body: branch_id, service_id, booking_date, booking_time, patient_name, phone, [email, philhealth_no, notes] |
| GET | `/track/:reference` | path: reference (`LS-BK…`/`LS-OR…`) |
| GET | `/announcements` | query: `limit` (≤20), `pinned` (`1`) |
| GET | `/products` | — |
| GET | `/pharmacies` | — (branches with payment info) |
| POST | `/orders` | body: branch_id, customer_name, phone, items[], payment_method, [payment_ref, email, philhealth_no, notes] |

### Admin (`server/src/routes/admin.js`, prefix `/api/admin`)
| Method | Path | Access |
|---|---|---|
| POST | `/login` | public (returns JWT) |
| GET | `/summary` | branch/super |
| GET/PATCH | `/bookings`, `/bookings/:id` | branch/super |
| GET/PATCH | `/orders`, `/orders/:id` | branch/super |
| GET/PUT | `/schedule`, `/schedule/:weekday` | branch/super |
| GET/PATCH | `/branch-settings` | branch/super |
| GET/POST/DELETE | `/capacity-blocks`, `/capacity-blocks/:id` | branch/super |
| GET | `/inventory`, `/inventory/network`, `/catalog` | any staff (network = stock at all branches) |
| POST/PATCH | `/inventory`, `/inventory/:id` | manager/super |
| POST | `/inventory/:id/adjust` | any staff (handlers can only reduce stock) |
| GET | `/stock-movements` | any staff |
| GET/POST/PATCH/DELETE | `/announcements`, `/announcements/:id` | super |
| GET/POST/PATCH | `/branches`, `/branches/:id` | super |
| GET/POST/PATCH | `/services`, `/services/:id` | super |
| GET/POST/PATCH | `/products`, `/products/:id` | super |
| GET/POST/PATCH | `/admins`, `/admins/:id` | super |

---

## 10. Hosting & Domain

### 10.1 Hosting (current)
| Part | Where it runs | Notes |
|---|---|---|
| Website (`dist/`) | **GoDaddy** web hosting (Apache) | Upload the build to `public_html`, including `.htaccess` |
| API (`server/`) | **Render** web service | `https://life-saver-care-circle-inc-a6qd.onrender.com`. Root directory `server`, start command `npm start` |
| Database | **AWS RDS** (PostgreSQL) | SSL with `global-bundle.pem`. Security group must allow Render's outbound IPs on port 5432 |

**Things to know:**
- Render's free plan puts the API to sleep after 15 idle minutes; the next visitor waits about a minute. A free uptime pinger (UptimeRobot on `/api/health`) or Render's paid plan avoids this.
- Creating a **new** Render service gives it a new address, so `VITE_API_URL` must be updated and the website rebuilt and re-uploaded. The new service also needs its environment variables re-entered and its outbound IPs allowed in the RDS security group.

### 10.2 Domain
- **lscarecircle.com.ph**, registered and hosted at **GoDaddy**.
- Optional: give the API its own address (`api.lscarecircle.com.ph`) with a CNAME in GoDaddy pointing to the Render service. The website address then stays the same even if the Render service is replaced.

---

## 11. How to Operate

### 11.1 Prerequisites
- Node.js + npm
- AWS RDS login details (`RDS_*` values)
- Your IP address allowed in the RDS security group (port 5432), otherwise the local backend can't connect

### 11.2 Database setup (one time)
1. Run `supabase/schema.sql` against the RDS database (any PostgreSQL client).
2. `cd server` and `node scripts/run-migrations.js` — applies migrations 002, 003, and 004.

### 11.3 Backend
```bash
cd server
npm install
# create server/.env from server/.env.example and fill the RDS_* values and JWT_SECRET
# make sure global-bundle.pem is inside server/
node scripts/seed-admins.js   # first time only: corporate admin + manager/handler per branch
npm run dev                    # API on http://localhost:4000 — look for "Connected to RDS"
```

### 11.4 Frontend
```bash
# from repo root
npm install
npm run dev                    # Vite dev server (proxies /api → :4000)
```

### 11.5 Publishing a new version
```bash
npm run build                  # uses VITE_API_URL from .env.production
```
Upload everything inside `dist/` (including `.htaccess`) to GoDaddy `public_html`. Backend changes deploy on Render automatically when pushed to GitHub.

### 11.6 Using the system
- **Patients:** open the site → find a branch / book a visit / order medicines → save the reference number → check status under "Track".
- **Staff:** log in at `/admin`. What each role can do is listed in section 8.2.
- **Change every default password** (`lifesaver2026`) right after the accounts are created.

---

## 12. Notes for Future Work
- Fill real branch **addresses, phones, and map embeds** (all 13 are blank in the database).
- Tag **AnimalBite Centers** if applicable.
- Add `app.set('trust proxy', 1)` in `server/src/index.js`. Without it, the login limit counts all staff as one visitor behind Render's proxy.
- Remove the unused `@supabase/supabase-js` package from `server/package.json`.
- SEO + Google Analytics + Google Business Profile (see `docs/PROJECT-LOG.md`).
