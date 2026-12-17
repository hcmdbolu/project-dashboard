# Deploying GSL Enterprise Portfolio Dashboard on Plesk — What Changes

This document details every configuration, code, infrastructure, and operational change required to move the **GSL Enterprise Portfolio Management Dashboard** from its current **Vercel + Render + Supabase** setup (see `DEPLOYMENT_GUIDE.md`) onto **Plesk**.

---

## 1. First Decision: Keep Supabase Cloud or Replace It?

Before changing any code, decide which of the two architectures you are deploying on Plesk:

| Architecture | What Runs on Plesk | Effort & Code Changes | Recommended? |
| :--- | :--- | :--- | :--- |
| **Option A: Hybrid (Plesk + Supabase Cloud)** | React frontend (`client/dist`) + Express API (`server/dist`) on Plesk; PostgreSQL, Auth, RLS, Realtime & User Presence remain on Supabase Cloud | **Low** — ~3 small config/code changes, **zero database rewrite** | **Yes (Strongly Recommended)** |
| **Option B: 100% Self-Hosted on Plesk (No Supabase)** | React + Express + Local PostgreSQL on Plesk | **Very High** — Major backend rewrite (see Section 8) | Only if mandated by on-premise data residency policy |

Sections 2–7 below detail **Option A (Plesk replacing Vercel + Render while keeping Supabase)**. Section 8 details what additionally changes if you choose **Option B**.

---

## 2. Hosting Topology Change (Vercel + Render → Plesk Domains)

On Plesk, you can host the frontend and API in either of two layouts:

### Layout 1: Two Subdomains (Simplest & Cleanest)
- **Frontend (Static Hosting):** `https://portfolio.yourdomain.com` → Document Root serves compiled `client/dist/`
- **Backend (Plesk Node.js App):** `https://api.portfolio.yourdomain.com` → Application Root holds `server/`, startup file `dist/index.js`

### Layout 2: Single Domain with Nginx Reverse Proxy
- `https://portfolio.yourdomain.com/` → serves `client/dist/`
- `https://portfolio.yourdomain.com/api/*` → Nginx proxies to the local Node.js backend
- Benefit: Eliminates cross-origin (`CORS`) preflight requests; `VITE_API_BASE_URL` can be set to `https://portfolio.yourdomain.com` (same origin).

---

## 3. Exact Code & Config Changes Required in This Repository

### 3.1 Replace `client/vercel.json` (SPA Routing, Caching & Security Headers)
Plesk **ignores** `client/vercel.json`. Without a web-server rewrite rule, refreshing any client-side route (`/dashboard`, `/projects/123`, `/budgets`, `/admin/users`) will return **404 Not Found**.

#### If Plesk serves the frontend via Apache (`.htaccess`)
Add a `.htaccess` file inside `client/public/.htaccess` (Vite automatically copies `client/public/` into `client/dist/` on build):

```apache
Options -MultiViews
RewriteEngine On

# Force HTTPS
RewriteCond %{HTTPS} !=on
RewriteRule ^ https://%{HTTP_HOST}%{REQUEST_URI} [L,R=301]

# SPA fallback: route non-file requests to index.html
RewriteCond %{REQUEST_FILENAME} !-f
RewriteCond %{REQUEST_FILENAME} !-d
RewriteRule ^ index.html [QSA,L]

# Cache hashed Vite assets aggressively; never cache index.html
<IfModule mod_headers.c>
  <FilesMatch "^index\.html$">
    Header set Cache-Control "no-cache, no-store, must-revalidate"
  </FilesMatch>
  <FilesMatch "\.(js|css|png|jpg|jpeg|svg|woff2)$">
    Header set Cache-Control "public, max-age=31536000, immutable"
  </FilesMatch>

  # Security headers (migrated from client/vercel.json)
  Header always set X-Content-Type-Options "nosniff"
  Header always set X-Frame-Options "DENY"
  Header always set Referrer-Policy "strict-origin-when-cross-origin"
</IfModule>
```

#### If Plesk serves static files via Nginx (**Apache & nginx Settings → Additional nginx directives**)
```nginx
location / {
    try_files $uri $uri/ /index.html;
}

location /assets/ {
    add_header Cache-Control "public, max-age=31536000, immutable";
}

location = /index.html {
    add_header Cache-Control "no-cache, no-store, must-revalidate";
}

add_header X-Content-Type-Options "nosniff" always;
add_header X-Frame-Options "DENY" always;
add_header Referrer-Policy "strict-origin-when-cross-origin" always;
```

---

### 3.2 Make `server/src/index.ts` Phusion Passenger–Safe
Plesk runs Node.js applications through **Phusion Passenger**. Two details in `server/src/index.ts` should be adjusted:

1. **Good news — CommonJS compatibility already works:** Because `server/package.json` omits `"type": "module"`, `tsc` compiles `server/dist/index.js` to CommonJS (`require(...)`), which Phusion Passenger loads reliably without needing an ESM wrapper.
2. **Fix `PORT` binding for Passenger (Important):**
   - Currently in `server/src/index.ts` (lines 18 & 67):
     ```ts
     const port = Number(process.env.PORT || 4000);
     // ...
     app.listen(port, '0.0.0.0', () => { ... });
     ```
   - Under Plesk/Passenger, `process.env.PORT` can sometimes be a **named pipe / Unix socket string** (not a number), in which case `Number(process.env.PORT)` produces `NaN` and fails to start. Also, Passenger intercepts `app.listen(port)` automatically without forcing `'0.0.0.0'`.
   - **Recommended change in `server/src/index.ts`:**
     ```ts
     const rawPort = process.env.PORT || '4000';
     const port = /^\d+$/.test(rawPort) ? Number(rawPort) : rawPort;

     if (typeof port === 'number') {
       app.listen(port, '0.0.0.0', () => {
         console.log(`GSL Enterprise Portfolio API listening on 0.0.0.0:${port}`);
         startOverdueActionsCron();
       });
     } else {
       app.listen(port, () => {
         console.log(`GSL Enterprise Portfolio API listening on Passenger socket ${port}`);
         startOverdueActionsCron();
       });
     }
     ```
3. **`trust proxy` stays as-is:** `app.set('trust proxy', 1)` in `server/src/index.ts` already works properly behind Plesk's Nginx reverse proxy.

---

### 3.3 Move the Daily Cron Job Out of Node.js Into Plesk Scheduled Tasks
Currently, `server/src/jobs/overdueActions.ts` runs `node-cron` in-process at `01:00 WAT (Africa/Lagos)` to:
- Mark past-due `leadership_actions` as `Overdue`
- Capture daily `health_score_snapshots`

**Why this changes on Plesk:**
- Phusion Passenger automatically **shuts down idle Node.js worker processes** after a period of inactivity, and can **spin up multiple workers** under load.
- If the worker is asleep at `01:00 WAT`, `node-cron` will **never fire**. If 2 workers are running, it fires **twice**.

**What to change:**
1. Set `ENABLE_OVERDUE_CRON=false` in Plesk's Node.js environment variables for the web process.
2. Add a small CLI entry script in `server/src/jobs/runDailySync.ts` (compiled to `server/dist/jobs/runDailySync.js`) that runs `syncOverdueLeadershipActions()` and `captureAllHealthSnapshots()`, then exits cleanly (`process.exit(0)`).
3. Register it in **Plesk → Websites & Domains → Scheduled Tasks (Cron)** to run daily at `01:00` (`Africa/Lagos` / server-time equivalent):
   ```bash
   /opt/plesk/node/22/bin/node /var/www/vhosts/yourdomain.com/api-server/dist/jobs/runDailySync.js
   ```

---

### 3.4 Explicitly Declare `vite` in `client/package.json` (Build Reliability)
In `client/package.json`, `vite` is currently resolved transitively rather than listed explicitly in `devDependencies`. Before building on Plesk (or CI), add `"vite"` explicitly in `client/package.json` `devDependencies` (e.g. `"vite": "^7.3.8"` or matching your lockfile) and use `npm ci` so builds are deterministic across Plesk servers.

---

### 3.5 Build Strategy & RAM Limits on Plesk
- Vite + TypeScript bundling (`tsc && vite build` with `recharts` and `xlsx`) can spike memory to ~800 MB–1.5 GB. On shared Plesk plans with low RAM/cgroups limits, running `npm run build` directly on the server can fail with `Killed` / `JavaScript heap out of memory`.
- **Two reliable build options:**
  1. **Build locally or via GitHub Actions** and deploy `client/dist/` + `server/dist/` (plus `server/package.json` & `server/package-lock.json`) via Plesk Git Deployment / SFTP / rsync, then run `npm ci --omit=dev` on Plesk for `server/`.
  2. **Build on Plesk VPS (if >= 2 GB RAM):** Configure Plesk Git Deployment Actions to run `npm ci && npm run build` in `client/` and `server/`.

---

## 4. Environment Variables & File Placement Changes

### 4.1 Frontend Variables (Build-Time Only!)
Vite bakes `VITE_*` variables into the static JS bundle **during `npm run build`**. Setting them in Plesk's runtime UI does **not** affect an already-built `client/dist/`.

Create `client/.env.production` before running `npm run build` (do **not** commit secrets to Git):

| Variable | Old Value (Vercel + Render) | New Value (Plesk) |
| :--- | :--- | :--- |
| `VITE_SUPABASE_URL` | `https://<ref>.supabase.co` | Same Supabase Project URL |
| `VITE_SUPABASE_ANON_KEY` | Supabase `anon` key | Same Supabase `anon` key |
| `VITE_API_BASE_URL` | `https://...onrender.com` | `https://api.portfolio.yourdomain.com` *(no trailing slash!)* |
| `VITE_CURRENCY_CODE` | `NGN` | `NGN` |

> **Warning:** `PortfolioContext.tsx` and `UserManagementPage.tsx` fall back to `http://localhost:4000` if `VITE_API_BASE_URL` is omitted at build time. Always verify `VITE_API_BASE_URL` is present before building `client/dist/`.

### 4.2 Backend Variables (Runtime in Plesk Node.js Panel)
Configure these in **Plesk → Websites & Domains → `api.portfolio.yourdomain.com` → Node.js → Custom environment variables**:

| Variable | Old Value (Render) | New Value (Plesk) |
| :--- | :--- | :--- |
| `NODE_ENV` | `production` | `production` |
| `PORT` | `10000` | **Leave unset** (Passenger injects it automatically) |
| `CORS_ORIGIN` | `https://...vercel.app` | `https://portfolio.yourdomain.com` *(comma-separate if adding `www.`)* |
| `ENABLE_OVERDUE_CRON` | `true` | `false` *(use Plesk Scheduled Tasks instead — see 3.3)* |
| `SUPABASE_URL` | Supabase Project URL | Same Supabase Project URL |
| `SUPABASE_ANON_KEY` | Supabase `anon` key | Same Supabase `anon` key |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase `service_role` secret | Same `service_role` secret *(strictly server-side only)* |

### 4.3 Directory Security on Plesk (Critical!)
Never place `server/` or `.env` inside a public `httpdocs/` folder. Use Plesk's separated folder structure:
```text
/var/www/vhosts/yourdomain.com/
├── portfolio-frontend/        <-- Document Root for portfolio.yourdomain.com (contents of client/dist + .htaccess)
└── api-server/                <-- Application Root for api.portfolio.yourdomain.com (NOT publicly served)
    ├── dist/                  <-- Startup file: dist/index.js
    ├── node_modules/
    ├── package.json
    └── public/                <-- Empty folder set as Document Root for api.portfolio.yourdomain.com
```

---

## 5. Plesk Settings, Node Version, SSL & Supabase Changes

1. **Node.js Version on Plesk:**
   - Select **Node.js 20.x or 22.x** in **Plesk → Node.js** (`server/package.json` requires `node >= 20.0.0`).
2. **SSL / HTTPS (Let's Encrypt):**
   - Issue free Let's Encrypt certificates in Plesk for **both** `portfolio.yourdomain.com` and `api.portfolio.yourdomain.com`.
   - Enable **Permanent SEO-safe 301 redirect from HTTP to HTTPS** on both domains.
   - HTTPS is mandatory so browsers do not block API fetches (mixed content) or Supabase Realtime WebSockets (`wss://`).
3. **Update Supabase Auth URL Configuration:**
   - In Supabase Dashboard → **Authentication → URL Configuration**:
     - Set **Site URL** to `https://portfolio.yourdomain.com`
     - Add `https://portfolio.yourdomain.com/**` to **Redirect URLs**
     - Click **Save**.
4. **Files No Longer Used on Plesk:**
   - `render.yaml` (Render Blueprint only — can be ignored or removed)
   - `client/vercel.json` (Vercel routing/headers only — replaced by `.htaccess` / Nginx directives)

---

## 6. Features That Work Out of the Box on Plesk (No Changes Needed)

When keeping Supabase Cloud (Option A), all of the following work identically on Plesk:
- **PostgreSQL schema, triggers, and 5-tier RLS policies** (`supabase/migrations/001`–`006`)
- **Supabase Realtime database sync** (`postgres_changes` across all tables)
- **Live User Presence lights** (Online green / Offline red / Not Signed In orange via Supabase Realtime Presence & `GET /api/admin/users`)
- **Inline budget updates, user campus editing, Excel import, CSV export, and Board Pack PDF printing**
- **Express API routes** (`/api/health`, `/api/portfolio`, `/api/admin`, `/api/departments`, `/api/budgets`, `/api/executive`)

---

## 7. Quick Plesk Cutover Checklist

1. [ ] Create subdomains `portfolio.yourdomain.com` and `api.portfolio.yourdomain.com` in Plesk and enable Let's Encrypt SSL on both.
2. [ ] Apply the Passenger-safe `PORT` fix in `server/src/index.ts`, build `server/dist/`, upload `server/` to `api-server/` (outside `httpdocs`), run `npm ci --omit=dev`, set Node.js **20/22**, Startup File `dist/index.js`, and configure runtime env vars.
3. [ ] Verify `https://api.portfolio.yourdomain.com/api/health` returns `{"status":"ok",...}`.
4. [ ] Set `client/.env.production` with `VITE_API_BASE_URL=https://api.portfolio.yourdomain.com`, add `.htaccess` (or Nginx SPA directives), run `npm run build` in `client/`, and upload `client/dist/` to `portfolio.yourdomain.com`'s Document Root.
5. [ ] Update `CORS_ORIGIN` on Plesk Node.js and **Site URL / Redirect URLs** in Supabase Auth to `https://portfolio.yourdomain.com`.
6. [ ] Set `ENABLE_OVERDUE_CRON=false` and configure the daily `01:00 WAT` Plesk Scheduled Task.
7. [ ] Test hard-refreshing `/dashboard`, `/budgets`, and `/admin/users` (confirm no 404s), test creating/updating a user & campus, updating a budget, and verifying live presence lights across two browser sessions.

---

## 8. What Changes If You Also Remove Supabase Completely (Option B — 100% Self-Hosted on Plesk)

If you want to host **everything** (including the database and authentication) directly on Plesk without Supabase Cloud, the scope changes from a deployment tweak to a **backend & auth architecture rewrite**:

1. **Database Engine:** Plesk must have **PostgreSQL** enabled (not MySQL/MariaDB), because `supabase/migrations/` relies heavily on PostgreSQL-only features: `uuid`, custom `ENUM` types, `GENERATED ALWAYS AS (...) STORED`, PL/pgSQL trigger functions, `SECURITY DEFINER`, and Row-Level Security (`RLS`).
2. **Authentication System:** You must build custom auth endpoints in Express (`POST /api/auth/login`, `/register`, `/refresh`, `/logout`), store bcrypt/Argon2 password hashes in PostgreSQL, issue & verify your own JWTs/sessions, and rewrite `client/src/context/AuthContext.tsx` to replace `supabase.auth.*`.
3. **Replace Direct Browser DB Calls (`PortfolioContext.tsx`):** Currently `client/src/context/PortfolioContext.tsx` queries 13 tables directly from the browser via `supabase.from(...)`. Without Supabase PostgREST + RLS, you must expose full CRUD REST endpoints in Express for every table (`projects`, `categories`, `risks`, `leadership_actions`, `audit_logs`, `operational_kpis`, `project_owners`, `project_department_owners`, etc.) and re-implement every Postgres RLS ownership/department check in Express middleware.
4. **Replace Realtime & Presence Lights:** Remove `supabase.channel(...)` and add **Socket.IO** or native **WebSockets** to Express (note: WebSockets on Plesk require configuring Nginx `proxy_set_header Upgrade` / `Connection "upgrade"` and ensuring Passenger/Node WebSocket support is enabled on your Plesk plan).
5. **User Last Sign-In Tracking:** Add a `last_sign_in_at timestamptz` column to `public.profiles` and update it on login so the Offline (red) vs. Not Signed In (orange) lights continue working without `auth.users`.
