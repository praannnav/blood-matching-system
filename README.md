# 🩸 Blood Emergency Matching PWA

> Location-aware emergency blood coordination platform connecting hospitals/patients with verified blood-bank inventory first, and nearby eligible donors for calculated shortages. Built for full production deployment on **Cloudflare Workers**, **Cloudflare D1**, and **Cloudflare Pages**.

---

## 🚀 Key Features

- **PWA & Offline Fallback**: Service Worker caching, offline support, installable standalone Web App Manifest.
- **Role-Based Access Control**:
  - `PATIENT`: Emergency request creation, live fulfillment tracking, cancellation.
  - `DONOR`: Profile & availability toggle, Geolocation API update, 6-month cooldown countdown, accept/reject match.
  - `HOSPITAL_STAFF`: Request verification queue, inventory stock viewer, candidate review, donation confirmation.
  - `BLOOD_BANK_STAFF`: Blood inventory CRUD across groups and components (`WHOLE_BLOOD`, `RED_CELLS`, `PLATELETS`, `PLASMA`, `CRYOPRECIPITATE`).
  - `ADMIN`: System-wide statistics, staff account provisioning, and audit logs.
- **Atomic Inventory & Shortage Logic**:
  - Request e.g. 6 units O+. Blood bank available = 4 -> Reserves 4 atomically via D1 batch -> Shortage = 2 -> Matches donors for remaining 2.
- **Donor Matching Pipeline**:
  - ABO/Rh blood compatibility matrix.
  - Configurable **6-month eligibility cooldown** reading from complete donation history.
  - Multi-factor composite ranking: Haversine distance, exact vs compatible score, availability, and response history.
- **Privacy By Design**:
  - Donor notifications **never disclose patient identifying data**. Only blood group, hospital name, distance, and urgency are shared.
- **Security & Crypto**:
  - PBKDF2 password hashing with Web Crypto API (100,000 iterations, SHA-256).
  - HMAC-SHA256 signed JWT tokens.

---

## 🛠️ Tech Stack

| Layer | Technology |
|---|---|
| Frontend | Vanilla HTML5 + CSS3 + ES Modules (PWA) |
| Backend Runtime | Cloudflare Workers (TypeScript) |
| Web Framework | Hono v4 |
| Database | Cloudflare D1 (SQLite) with Drizzle ORM |
| Validation | Zod |
| Testing | Vitest (Unit & Integration) |
| Deployment | Cloudflare Workers + D1 + Pages |

---

## 📂 Project Structure

```
blood-emergency/
├── frontend/                     # Vanilla PWA Frontend
│   ├── index.html                # App shell & role dashboard renderer
│   ├── manifest.json             # PWA installable manifest
│   ├── service-worker.js         # Cache-first shell, network-first API, push listener
│   ├── css/
│   │   └── style.css             # Responsive styling with design tokens
│   └── js/
│       ├── api.js                # Centralized fetch wrapper with JWT
│       ├── auth.js               # Auth session management
│       ├── location.js           # Browser Geolocation API helper
│       └── app.js                # Role-based dashboard controller
├── src/
│   ├── db/
│   │   └── schema.ts             # 11 D1 tables with relations & indexes
│   ├── shared/schemas/           # Shared Zod validation schemas
│   │   ├── auth.ts
│   │   ├── request.ts
│   │   ├── donor.ts
│   │   ├── inventory.ts
│   │   └── match.ts
│   ├── server/
│   │   ├── utils/crypto.ts       # PBKDF2 & HMAC-SHA256 JWT
│   │   └── modules/              # Domain-driven server modules
│   │       ├── auth/
│   │       ├── hospitals/
│   │       ├── blood-banks/
│   │       ├── inventory/        # Atomic reservation logic
│   │       ├── donors/
│   │       ├── matching/         # Compatibility matrix, ranker, 6-month rule
│   │       ├── requests/         # Patient request & hospital verification
│   │       ├── matches/          # Donor response & hospital confirmation
│   │       ├── donations/        # Complete historical donation records
│   │       ├── notifications/    # Multi-channel delivery (Push, WhatsApp, Email)
│   │       └── admin/            # Audit logs & provisioning
│   └── worker/
│       ├── db.ts                 # AsyncLocalStorage context & D1 proxies
│       └── index.ts              # Hono Worker entry point
├── migrations/                   # D1 SQL migrations & seed data
│   ├── 0000_blood_emergency_init.sql
│   └── 0001_seed_config_and_data.sql
└── tests/
    ├── unit/                     # Matrix, 6-month rule, ranker, crypto tests
    └── integration/              # End-to-end API & lifecycle integration tests
```

---

## 🧪 Testing

To run the full suite of unit and integration tests:

```bash
npm test
```

To run TypeScript verification:

```bash
npx tsc --noEmit
```

---

## 🌐 Local Development

1. Install dependencies:
```bash
npm install --legacy-peer-deps
```

2. Run local Cloudflare Worker with local D1:
```bash
npx wrangler d1 migrations apply blood_emergency_db --local
npm run worker:dev
```

Open `http://localhost:8787` in your browser.

---

## 🚢 Production Cloudflare Deployment

### 1. Create Cloudflare D1 Database
```bash
wrangler d1 create blood_emergency_db
```
Copy the generated `database_id` and paste it into `wrangler.toml`:
```toml
[[d1_databases]]
binding = "DB"
database_name = "blood_emergency_db"
database_id = "<YOUR_ACTUAL_D1_DATABASE_ID>"
```

### 2. Apply Migrations to Production D1
```bash
wrangler d1 migrations apply blood_emergency_db --remote
```

### 3. Configure Secrets
```bash
wrangler secret put SESSION_SECRET
wrangler secret put VAPID_PUBLIC_KEY
wrangler secret put VAPID_PRIVATE_KEY
wrangler secret put WHATSAPP_TOKEN
wrangler secret put WHATSAPP_PHONE_ID
wrangler secret put EMAIL_API_KEY
```

### 4. Deploy to Cloudflare
```bash
npm run worker:deploy
```

### 5. Automated CI/CD via GitHub Actions
This repository includes [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml), which automatically runs TypeScript checks and Vitest tests on every push and deploys to Cloudflare Workers when the following GitHub repository secrets are configured:
- `CLOUDFLARE_API_TOKEN`
- `CLOUDFLARE_ACCOUNT_ID`

Your Blood Emergency Matching PWA will now be live on Cloudflare Workers and served globally across Cloudflare edge data centers.
