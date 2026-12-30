# TeamMind — Developer Guide & Engineering Log

> Complete step-by-step developer documentation for **TeamMind**: what we built, how we built it, every major bug/difficulty we hit, and exactly how we fixed it.

**Author:** Shlok Gupta ([@LogicHymn](https://github.com/LogicHymn))  
**Collaborator:** Vaibhav Sharma ([@Vaibhav-185](https://github.com/Vaibhav-185))  
**Repository:** https://github.com/LogicHymn/TeamMind  
**Copyright:** © 2026 Shlok Gupta (LogicHymn). See [LICENSE](./LICENSE).

---

## Table of Contents

- [Current Architecture & Folder Structure](#current-architecture--folder-structure)
- [Quick Start (Local Development)](#quick-start-local-development)
- [Environment Variables](#environment-variables)
- [Current Authentication Flow (Option B)](#current-authentication-flow-option-b)
- [Running Automated Security Tests](#running-automated-security-tests)
- [Difficulties Faced & How We Solved Them](#difficulties-faced--how-we-solved-them)
- [Production Deployment Checklist](#production-deployment-checklist)
- [Build Log (Day-wise — Simple Hinglish)](#build-log-day-wise--simple-hinglish)

---

## Current Architecture & Folder Structure

```text
TeamMind/
├── backend/
│   ├── prisma/
│   │   └── schema.prisma                  # User, PasswordResetToken, EmailOtp, Role, Workspace, Membership
│   ├── src/
│   │   ├── config/
│   │   │   ├── config.js                  # Env validation, fail-fast checks, TRUST_PROXY parser
│   │   │   └── db.js                      # PrismaClient instance + connectToDB()
│   │   ├── controllers/
│   │   │   ├── auth.controller.js         # Option B auth, login, logout, logout-all, OTP, reset, Google OAuth
│   │   │   └── workspace.controller.js    # Workspace CRUD, roles, last-admin guardrails
│   │   ├── middlewares/
│   │   │   ├── auth.middleware.js         # JWT cookie + DB user + tokenVersion verification
│   │   │   ├── verified.middleware.js     # requireVerifiedEmail (403)
│   │   │   ├── role.middleware.js         # requireWorkspaceRole(...roles) (403)
│   │   │   ├── rateLimit.middleware.js    # IP + normalized email rate limiters
│   │   │   └── proxySecret.middleware.js  # Timing-safe x-proxy-secret guard on /api/*
│   │   ├── routes/
│   │   │   ├── auth.routes.js
│   │   │   └── workspace.routes.js
│   │   ├── utils/
│   │   │   └── email.js                   # Gmail SMTP (Nodemailer) -> Resend HTTP API fallback
│   │   └── app.js                         # trust proxy, helmet, cors, json, cookies, proxySecret, routes
│   ├── tests/
│   │   ├── dbGuard.js                     # Blocks tests if TEST_DATABASE_URL matches NEON_URI (pooled/direct)
│   │   ├── security.unit.test.mjs         # Pure unit tests (no DB required)
│   │   └── auth.security.test.mjs         # Full integration + parallel race-condition tests
│   ├── vitest.config.js
│   ├── .env.example
│   ├── package.json
│   └── server.js
├── frontend/
│   ├── src/
│   │   ├── components/                    # Alert, AuthLayout, Brand, CreateWorkspaceModal, GoogleAuthButton, Navbar, OtpInput, PasswordInput, ProtectedRoute
│   │   ├── context/AuthContext.jsx
│   │   ├── lib/                           # api.js (relative /api/*), config.js (Google Client ID)
│   │   ├── pages/                         # Landing, Register, VerifyOtp, SetPassword, Login, ForgotPassword, ResetPassword, Dashboard
│   │   ├── App.jsx
│   │   └── index.css                      # Tailwind CSS v4
│   ├── vercel.json                        # Security headers, /api routes transform (x-proxy-secret), SPA fallback
│   ├── vite.config.js                     # Dev /api proxy -> http://localhost:3000
│   ├── .env.example
│   └── package.json
├── LICENSE
├── README.md                              # Public project overview
└── DEVELOPER_GUIDE.md                     # This file
```

---

## Quick Start (Local Development)

### 1. Backend
```powershell
cd backend
npm install
# Copy .env.example -> .env and fill required values (NEON_URI, JWT_SECRET, etc.)
npx prisma db push
npm run dev
```

### 2. Frontend (separate terminal)
```powershell
cd frontend
npm install
# Copy .env.example -> .env and set VITE_GOOGLE_CLIENT_ID
npm run dev
```

Open `http://localhost:5173`. Vite proxies all `/api/*` requests to `http://localhost:3000` so `httpOnly` cookies remain first-party.

---

## Environment Variables

- **`backend/.env`** (never commit — see `backend/.env.example`):
  - Required: `NEON_URI`, `JWT_SECRET`
  - Required in production: `PROXY_SECRET` (must match Vercel env var)
  - Optional: `GOOGLE_CLIENT_ID`, `CLIENT_URL`, `NODE_ENV`, `TRUST_PROXY` (integer hop count only, never `"true"`), `ENABLE_IP_DEBUG`
  - Email (choose one or both): `GMAIL_USER` + `GMAIL_APP_PASSWORD` (preferred in local dev) / `RESEND_API_KEY` + `EMAIL_FROM` (recommended in production)
  - Testing only: `TEST_DATABASE_URL` (must point to a **separate** Neon branch/database)
- **`frontend/.env`** (never commit — see `frontend/.env.example`):
  - `VITE_GOOGLE_CLIENT_ID` (same public Client ID as backend `GOOGLE_CLIENT_ID`)
  - *(Note: `VITE_API_URL` was removed because all requests use relative `/api/...` paths.)*

---

## Current Authentication Flow (Option B)

```text
Email Signup (Pre-registration Hijack Proof):
  POST /api/auth/register { name, email }         -> passwordHash stays null, sends OTP async
  POST /api/auth/verify-otp { email, otp }        -> atomic attempt claim + wipes legacy passwordHash
                                                     + sets single-use httpOnly setPasswordToken cookie
  POST /api/auth/set-password { password }        -> UTF-8 72-byte check, consumes token atomically,
                                                     sets passwordHash, increments tokenVersion, clears cookie
  POST /api/auth/login { email, password }        -> dummy bcrypt + generic 401 + atomic lockout + JWT cookie

Google OAuth:
  POST /api/auth/google { idToken }               -> lookup by googleId first; links by email ONLY for
                                                     @gmail.com or Google Workspace (payload.hd).
                                                     Unverified linked account wipes passwordHash,
                                                     increments tokenVersion, deletes OTPs & reset tokens.

Session Revocation:
  POST /api/auth/logout                           -> clears cookie (current browser)
  POST /api/auth/logout-all                       -> increments tokenVersion (revokes ALL devices)
  POST /api/auth/reset-password                   -> sets passwordHash, verifies email, unlocks,
                                                     increments tokenVersion
```

---

## Running Automated Security Tests

```powershell
cd backend
# Sync schema to your SEPARATE Neon test branch only (never main DB):
$env:NEON_URI = "<YOUR_TEST_BRANCH_URL>"
npx prisma db push
Remove-Item Env:NEON_URI

# Run unit + integration + parallel race-condition tests
npm test
```

Latest verified run:
- `tests/security.unit.test.mjs`: **8 passed** (DB guard incl. pooled-vs-direct URLs, `PROXY_SECRET` config/middleware, 72-byte UTF-8 emoji password check)
- `tests/auth.security.test.mjs`: **10 passed** (Helmet, `SameSite=Lax`, Option B signup/re-register/legacy wipe, parallel `set-password`, `tokenVersion` & `logout-all`, Google domain check, OTP cooldown/cap & rate limit `429`, parallel race conditions, anti-enumeration, `requireVerifiedEmail`, `PROXY_SECRET`)
- **Total: 2 test files passed, 18 / 18 tests passed.**

---

## Difficulties Faced & How We Solved Them

| Problem / Failure | Root Cause | Solution |
| --- | --- | --- |
| `Cannot find module 'dotenv'` / `'./app'` | Missing package; `app.js` lived inside `src/` | Installed package; fixed import path to `./src/app`. |
| Neon `ENOTFOUND` (`Query refused`) | Local ISP/router DNS refused `*.neon.tech` while `8.8.8.8` resolved it | Switched Windows Wi-Fi IPv4 DNS to `8.8.8.8` / `1.1.1.1`. |
| `P1012` duplicate models in `schema.prisma` | Duplicate blocks & missing `User.memberships` relation after edits | Cleaned `schema.prisma` and verified with `npx prisma validate`. |
| `nodemon` didn't see new `.env` or Prisma model | `nodemon` doesn't watch `.env` or `node_modules/.prisma/client` | Manually restarted `npm run dev` after `.env` edits and `prisma db push`. |
| `EPERM` renaming `query_engine-windows.dll.node` | Running backend held file lock on Windows DLL | Stopped running server during regenerate; schema itself was already synced. |
| Postman Cookie Jar empty on `localhost` | Postman per-request cookie jar quirk despite valid `Set-Cookie` | Verified via `curl.exe -c/-b`, `Manage Cookies` domain allowlist, and later real browser via Vite proxy. |
| Google OAuth `401` (`audience` mismatch) | OAuth Playground used default Client ID (`407408718192...`) | Enabled *"Use your own OAuth credentials"* + added Playground redirect URI for testing. |
| Resend `onboarding@resend.dev` delivery limit | Sandbox domain only sends to account owner email | Wired **Gmail SMTP (Nodemailer)** as local dev option; keep Resend (with verified custom domain) for prod. |
| Git rebase/stash conflicts with teammate | Concurrent commits on `main` and local untracked starter files | Resolved conflicts cleanly, learned `git pull` before starting work, and used `Shlok` branch for risky refactors. |
| Vitest v5 crashed on `require("vitest")` | Vitest v5 disallows CommonJS `require()` | Converted tests to ESM `.mjs` using `import` + `createRequire(import.meta.url)`. |
| Pre-registration hijack design flaw | Password was saved on `/register` before email ownership proof | Switched to **Option B**: no password before OTP; single-use `httpOnly` `setPasswordToken` cookie post-OTP. |
| Direct-to-Render `X-Forwarded-For` spoof risk | Static Vercel rewrites didn't prove traffic came from Vercel | Used Vercel `routes` `transforms` injecting `x-proxy-secret: $PROXY_SECRET` + timing-safe Express guard (mandatory in prod). |
| `bcrypt` silently truncated emoji passwords | `.max(72)` checked UTF-16 chars, not UTF-8 bytes | Added `Buffer.byteLength(value, "utf8") <= 72` check in Zod `passwordSchema`. |

---

## Production Deployment Checklist

- [ ] Replace `YOUR-RENDER-BACKEND.onrender.com` in `frontend/vercel.json`.
- [ ] Generate one strong random `PROXY_SECRET` and set it in **both** Vercel and Render env vars.
- [ ] Set `NODE_ENV="production"` and `CLIENT_URL="https://<your-vercel-domain>"` on Render.
- [ ] Calibrate `TRUST_PROXY`: set `ENABLE_IP_DEBUG="true"`, hit `https://<vercel-domain>/api/debug/ip`, inspect `ips` / `xForwardedFor`, set exact integer hop count, then set `ENABLE_IP_DEBUG="false"`.
- [ ] Verify a custom domain in Resend for production emails.
- [ ] Add live Vercel URL to Google Cloud Console **Authorized JavaScript origins** and publish the OAuth app (`Testing` → `In production`).
- [ ] Rotate any secret ever pasted into chats, logs, or screenshots.

---

## Build Log (Day-wise — Simple Hinglish)

Yahan har commit ke baad likhenge ki **kya kiya aur kyu kiya**, taaki future mein jab agla project banao to ye log ek simple guide ki tarah kaam aaye.

### Day 1 — Backend Setup, Neon PostgreSQL & Prisma User Model (2026-12-26)

**Phase:** Phase 1 — TeamSync

#### Kya kiya aur kyu kiya?
- **Project ko 3 Phases mein divide kiya:**
  - *Phase 1:* Sirf TeamSync (Auth, Teams, Tasks).
  - *Phase 2:* IntelliDocs (OpenAI API ke saath RAG).
  - *Phase 3:* Apna khud ka trained model.
  - **Kyu?** Ek saath sab banane se confusion hota hai. Pehle ek chhota solid base banta hai, aur Phase 2 se humein comparison baseline bhi mil jata hai.
- **Express server banaya (`express`, `dotenv`, `nodemon`) aur 2 alag files rakhi:**
  - `src/app.js` — routes aur middleware (`express.json()`, `express.urlencoded()`) yahan rahenge.
  - `server.js` — sirf `.env` load karta hai, DB connect karta hai aur port `3000` par server start karta hai.
  - **Kyu?** Code clean rehta hai. Baad mein Socket.io ya testing add karna bahut aasaan ho jata hai.
- **`.gitignore` aur `.env.example` banaya:**
  - `.gitignore` mein `node_modules/` aur `.env` rakhe — taaki heavy packages aur secret keys (DB password, `JWT_SECRET`) galti se GitHub par push na hon.
  - `.env.example` mein sirf khali variable names rakhe — taaki dusron ko pata rahe kaunsi `.env` keys chahiye.
- **`src/config/config.js` banaya:**
  - Saari `.env` values ek hi jagah rakhi aur check lagaya (`if (!process.env.NEON_URI) throw ...`).
  - **Kyu?** Agar `.env` load na ho to confuse hone ke bajaye turant clear error mil jata hai.
- **MongoDB hata kar Neon (PostgreSQL) lagaya:**
  - **Kyu?** Phase 2 mein `pgvector` chahiye (AI embeddings store aur search karne ke liye), jo PostgreSQL mein built-in support karta hai.
- **Prisma ORM v6 setup kiya (`prisma/schema.prisma`) aur `User` model (`users` table) banaya:**
  - **Prisma 6 kyu?** Ye plain JavaScript/CommonJS (`require`) ke saath bina extra TypeScript ya driver-adapter setup ke seedha kaam karta hai — beginners ke liye best!
  - **`User` table ke fields kyu aise rakhe:**
    - `id` (`uuid`) — har user ki unique ID apne aap generate hogi.
    - `email` (`@unique`) — ek email se duplicate account nahi ban sakega.
    - `passwordHash?` aur `googleId?` — dono optional (`?`) hain taaki Google se login karne wale ko password na dena pade, aur **same email se Google + password dono ek hi account mein link** ho sakein.
    - `emailVerified` — OTP verify hone ke baad hi `true` hoga.
    - `failedLoginAttempts` aur `lockedUntil` — galat password bar-bar try karne (brute-force attack) se account lock karne ke liye.
    - `createdAt` / `updatedAt` — account kab bana aur kab update hua, Prisma khud track karega.
    - `@@map("users")` — code mein `prisma.user` likhenge, par database mein clean lowercase table name `users` banega.
  - `npx prisma db push` run karke table seedha Neon database mein bana diya aur Prisma Client generate ho gaya.
- **`src/config/db.js` ko `PrismaClient` par switch kiya:**
  - `{ prisma, connectToDB }` export kiya taaki `server.js` DB connect kar sake aur future APIs `prisma` use kar sakein.
  - Connection fail hone par `process.exit(1)` lagaya — **kyu?** Agar database (kitchen) hi band ho to server (restaurant) khula rakhne ka koi fayda nahi; `1` exit code se turant pata chal jata hai ki startup fail hua hai (**fail-fast** pattern).

#### Aaj jo errors aaye & kaise fix kiye (Next project mein yaad rakhna!)
- **`Cannot find module 'dotenv'`:** Package install karna bhoole the → `npm install dotenv` se fix hua.
- **`Cannot find module './app'`:** `app.js` `src/` folder ke andar tha, root mein nahi → path `./src/app` kiya.
- **Neon `ENOTFOUND` error:** `nslookup` se check kiya to pata chala Wi-Fi/ISP DNS (`10.212.224.67`) ne `Query refused` diya, jabki Google DNS (`8.8.8.8`) ne turant IP de diya → Windows Wi-Fi IPv4 DNS ko `8.8.8.8` / `1.1.1.1` par set kiya aur chal gaya!

#### Agla Step (Day 2)
- Pehla Auth API banana: `POST /api/auth/signup`.


---

### Day 2 — Register, Login, Logout, Lockout & Auth Middleware (2026-12-26)

**Phase:** Phase 1 — TeamSync (Auth Core)

#### Kya kiya aur kyu kiya?
- **4 packages install kiye (`bcryptjs`, `jsonwebtoken`, `cookie-parser`, `zod`):**
  - `bcryptjs` — password ko **hash** karke save karne ke liye (plain password kabhi DB mein store nahi karte).
  - `jsonwebtoken` — login ke baad **JWT token** banane aur verify karne ke liye.
  - `cookie-parser` — request mein aane wali `httpOnly` cookie ko `req.cookies` mein padhne ke liye.
  - `zod` (v4) — user ka input (`name`, `email`, `password`) validate karne ke liye.
- **Clean folder structure banaya:**
  - `src/routes/auth.routes.js` — sirf URLs (`/register`, `/login`, `/logout`, `/me`).
  - `src/controllers/auth.controller.js` — asli logic.
  - `src/middlewares/auth.middleware.js` — protected routes ke gate par khada **security guard**.
  - **Kyu?** Routes, logic, aur security checks alag rakhne se code padhna aur maintain karna aasaan ho jata hai.
- **`src/config/config.js` mein `JWT_SECRET` check add kiya:**
  - **Kyu?** Fail-fast! Agar `.env` mein `JWT_SECRET` missing ho, to server start hote hi turant bata de.
- **`POST /api/auth/register`:**
  - Zod se `name` (2–100), `email` (`trim().toLowerCase()`), aur `password` (8–72 chars — kyunki `bcrypt` 72 bytes ke baad ignore karta hai) validate kiya.
  - Duplicate email par `409 Conflict` aur race condition (`P2002`) bhi handle kiya.
  - `bcrypt.hash(password, 10)` se password hash kiya aur Prisma `select` se sirf safe fields return kiye (**`passwordHash` kabhi response mein nahi jata**).
- **`POST /api/auth/login`:**
  - Email na mile ya password galat ho → dono par same generic message (`"Invalid email or password"`) diya — **kyu?** Taaki attacker pata na kar sake ki kaunsa email registered hai.
  - Google-only account check (`!user.passwordHash`) add kiya.
  - **Brute-force protection (Account Lockout):** 5 galat password tries par account **15 min ke liye lock** (`423 Locked`). Purana lock expire hone par count wapas `1` se start hota hai (ek typo par dubara turant lock nahi hoga). Sahi login par count reset (`0`, `null`).
  - JWT token ko **`httpOnly` cookie** mein store kiya (`httpOnly: true` XSS se bachata hai, `secure` prod HTTPS ke liye, `sameSite: "lax"` CSRF se basic protection, `maxAge: 7 days`).
- **`POST /api/auth/logout`:**
  - `res.clearCookie("token", ...)` wahi same options (`httpOnly`, `secure`, `sameSite`) ke saath call kiya taaki browser cookie ko cleanly delete kare.
- **`auth.middleware.js` + `GET /api/auth/me`:**
  - Middleware `req.cookies.token` verify karta hai, DB mein check karta hai user abhi exist karta hai ya nahi (safe `select`), aur `req.user` set karke `next()` call karta hai.
  - `JsonWebTokenError` / `TokenExpiredError` par `500` ke bajaye clean `401` return karta hai.

#### Aaj jo cheezein / gotchas seekhe (Next project mein yaad rakhna!)
- **Zod v4 mein `error.issues` use hota hai** (`error.errors` ki jagah).
- **Login par `name` kyu nahi lete:** `name` unique nahi hota (2 logon ka same naam ho sakta hai); `email` `@unique` hai, aur login response mein `user.name` DB se waise bhi mil jata hai.
- **Postman Cookie Jar issue:** Backend ne valid `Set-Cookie` header (`token=...; Path=/; HttpOnly; SameSite=Lax`) bheja, lekin Postman Desktop ke `Manage Cookies` mein cookie store nahi hui (`0 cookies`), jis wajah se `/me` ko `401` mila. Ise `curl.exe` cookie jar ya Postman fix / frontend browser se baad mein verify karna hai.

#### Agla Step (Day 3 Roadmap)
1. Forgot / Reset Password
2. Email OTP Verification (`emailVerified: true`)
3. Google OAuth (same email = ek hi account)
4. Workspaces & Roles (`Admin`, `Member`, `Viewer`)


---

### Day 3 (Part 1) — Forgot & Reset Password (2026-12-27)

**Phase:** Phase 1 — TeamSync (Auth Security)

#### Kya kiya aur kyu kiya?
- **`prisma/schema.prisma` mein `PasswordResetToken` table add kiya (`password_reset_tokens`):**
  - `tokenHash` (`@unique`) — plain token DB mein kabhi save nahi karte (agar DB leak ho jaye tab bhi koi kisi ka password reset nahi kar sakta).
  - `userId` + `@relation(..., onDelete: Cascade)` — user delete ho to uske saare reset tokens bhi apne aap delete ho jayein.
  - `expiresAt` — token sirf **15 minute** valid rahega.
  - `usedAt?` — password reset hone ke baad timestamp lag jata hai (**single-use token**).
  - `npx prisma db push` run karke table Neon DB mein sync kiya.
- **Node ka built-in `crypto` module use kiya (no extra package!):**
  - `crypto.randomBytes(32).toString("hex")` se strong random token banaya.
  - **Reset token par `SHA-256`, password par `bcrypt` kyu?** Human password weak hota hai isliye slow `bcrypt` zaroori hai. 32-byte random token guess karna already impossible hai, aur `SHA-256` har baar same hash deta hai jisse DB mein `findUnique({ where: { tokenHash } })` turant match ho jata hai.
- **`POST /api/auth/forgot-password`:**
  - Email exist kare ya na kare (ya Google-only account ho) → **hamesha same `200 OK` message** return hota hai — **kyu?** Taaki attacker check na kar sake ki kaunsa email registered hai.
  - Purane unused tokens `deleteMany` se delete karke sirf naya token active rakha.
  - Plain token sirf terminal mein print hota hai (testing ke liye); API response mein **kabhi** nahi bhejte.
- **`POST /api/auth/reset-password`:**
  - Incoming token hash karke check karta hai: exist karta hai? unused hai? expire to nahi hua?
  - **`prisma.$transaction([...])`** use kiya — taaki password update, account unlock (`failedLoginAttempts: 0`, `lockedUntil: null`), aur token `usedAt` mark — teeno **ek saath (atomically)** hon.

#### Aaj jo concepts clear kiye (Revision notes!)
- **Zod** = gatekeeper (data DB mein jaane se pehle validate + clean karta hai); alternatives: `Joi`, `express-validator`, `Yup`.
- **Prisma** = JS aur PostgreSQL ke beech translator (jaise MongoDB ke liye Mongoose); alternatives: `Drizzle`, `Sequelize`, `Knex`, raw `pg` SQL.
- **Middleware order (protected routes):** `express.json()` → `cookieParser()` → `authMiddleware` (`401`) → `Zod` (`400`) → `Prisma` (DB).


---

### Day 3 (Part 2) — Email OTP Verification (2026-12-27)

**Phase:** Phase 1 — TeamSync (Auth Security)

#### Kya kiya aur kyu kiya?
- **`prisma/schema.prisma` mein `EmailOtp` table add kiya (`email_otps`):**
  - `otpHash` (`@unique` **nahi** hai — kyunki 2 alag users ko same 6-digit OTP mil sakta hai).
  - `userId` + `@relation(..., onDelete: Cascade)` — user delete ho to uske saare OTP records bhi delete ho jayein.
  - `attempts` (`@default(0)`) — galat OTP tries track karne ke liye (max **5** tries — brute-force protection).
  - `expiresAt` — OTP sirf **10 minute** valid rahega.
  - `usedAt?` — verify hone ke baad timestamp lag jata hai (**single-use OTP**).
  - `User` model par `emailOtps EmailOtp[]` relation add kiya aur `email_otps` table Neon DB mein sync kiya.
- **`POST /api/auth/send-otp`:**
  - Zod se `email` validate kiya (`trim().toLowerCase().email()`).
  - User exist na kare ya pehle se `emailVerified: true` ho → **hamesha same generic `200 OK` message** return hota hai (email enumeration se bachne ke liye).
  - Purane unused OTPs `deleteMany` se delete karke sirf naya OTP active rakha.
  - `crypto.randomInt(100000, 1000000).toString()` se secure 6-digit OTP banaya aur **`bcrypt.hash(otp, 10)`** karke DB mein save kiya.
  - Plain OTP sirf terminal mein `[DEV]` log hota hai (testing ke liye); email sending baad mein add hogi.
- **`POST /api/auth/verify-otp`:**
  - Zod se `email` aur `otp` (`/^\d{6}$/` — exact 6 digits) validate kiya.
  - Already verified user par `200` (`"Email is already verified"`).
  - Latest unused OTP (`orderBy: { createdAt: "desc" }`) nikal kar expiry aur attempt limit (`>= 5` → `429`) check kiya.
  - Galat OTP par `attempts` increment hota hai; 5th galat try par `429 Too many failed attempts`.
  - Sahi OTP par **`prisma.$transaction([...])`** se atomically `user.emailVerified = true` aur `otpRecord.usedAt = new Date()` set hota hai.
- **Kab `send-otp` use hota hai?**
  - `register` ke turant baad (abhi `register` khud OTP nahi bhejta).
  - **"Resend OTP"** ke liye (OTP expire hone par, email na milne par, ya 5 wrong attempts ke `429` ke baad).
  - Baad mein jab email verification enforce karenge (`login` ya sensitive actions par), tab unverified users ke liye.

#### Aaj jo errors aaye & kaise fix kiye (Next project mein yaad rakhna!)
- **`send-otp` par `500 Internal Server Error` (`auth.controller.js:399`):** `nodemon` `node_modules/.prisma/client` ko watch nahi karta. `prisma generate` run karne ke baad running server mein purana Prisma Client cached tha (`prisma.emailOtp` was `undefined`) → `nodemon` restart (`rs` ya `Ctrl+C` + `npm run dev`) karne se fix hua!
- **`nodemon app crashed` (`TypeError: argument handler must be a function`):** `src/routes/auth.routes.js` ke last mein `module.exports = router;` galti se delete ho gaya tha → wapas add karne se fix hua.
- **Wrong OTP par `"Email is already verified"` (`200`):** Woh account pehle se `emailVerified: true` tha, isliye OTP check hone se pehle hi response aa gaya — wrong OTP test karne ke liye hamesha **unverified** email use karo.
- **Resend OTP par Postman mein `200 OK` dikhe par terminal mein OTP print na ho:** Check karo ki user DB mein **exist** karta hai aur **`emailVerified` abhi `false`** hai (ye security design hai, bug nahi!).

#### Agla Step (Day 3 — Remaining)
- Google OAuth (same email = ek hi account)
- Workspaces & Roles (`Admin`, `Member`, `Viewer`)


---

### Day 3 (Part 3) — Google OAuth & Account Linking (2026-12-27)

**Phase:** Phase 1 — TeamSync (Auth Complete!)

#### Kya kiya aur kyu kiya?
- **`google-auth-library` install kiya:**
  - **Kyu?** Heavy `Passport.js` ke bajaye official lightweight library — ye Google ke signed `idToken` ko server par directly verify karti hai (ID-token flow mein `CLIENT_SECRET` bhi backend code mein zaroori nahi hota!).
- **`src/config/config.js` aur `.env.example` mein `GOOGLE_CLIENT_ID` add kiya:**
  - Startup par `throw` nahi lagaya — agar `.env` mein key na ho to server crash na ho, `/api/auth/google` clean `503` de.
- **`POST /api/auth/google` banaya (same email = ek hi account!):**
  - Zod se `idToken` validate kiya.
  - `googleClient.verifyIdToken({ idToken, audience: config.GOOGLE_CLIENT_ID })` se verify kiya — galat/expired ya kisi dusri app ke token par clean `401`.
  - Check kiya **`email_verified === true`** (unverified email par kabhi account link nahi karte!).
  - **3 Account Cases:**
    1. `googleId` pehle se DB mein hai → direct login.
    2. Same `email` pehle se password account ke saath hai → **`googleId` usi account mein link** ho jata hai + `emailVerified: true` (hijack rokne ke liye alag `googleId` par `409`).
    3. Bilkul naya user → naya account create (`passwordHash: null`, `emailVerified: true`).
  - Wahi same **JWT token + `httpOnly` cookie** set kiya jo normal login mein hota hai.

#### Aaj jo errors / doubts clear hue (Next project mein yaad rakhna!)
- **`Access Token` ≠ `ID Token`:** Backend verification ke liye `id_token` (`eyJ...`) chahiye hota hai, `access_token` (`ya29...`) nahi — iske liye `openid email profile` scope zaroori hai.
- **OAuth Playground default Client ID trap:** Agar Settings (⚙️) mein **`Use your own OAuth credentials`** tick na karo, to token Playground ke default ID (`407408718192...`) se sign hota hai aur hamara `audience` check usse `401` dekar reject karta hai (jo sahi security hai!).
- **`GOOGLE_CLIENT_ID` expire nahi hota** (permanent hai). Sirf `id_token` (~1 hr) expire hota hai — live website par Google button har login par fresh `id_token` deta hai.
- **Deploy Checklist:** Google Console mein live frontend URL (`Authorized JavaScript origins`), Audience ko `Testing` se `In production` (`Publish app`), aur Render env vars mein `GOOGLE_CLIENT_ID`, `NEON_URI`, `JWT_SECRET`, `NODE_ENV=production`.
- **`.env` edit karne ke baad `npm run dev` manually restart karna zaroori hai** (nodemon `.env` watch nahi karta).

#### Agla Step (Day 4 / Next)
- **Workspaces & Roles (`Admin`, `Member`, `Viewer`)** — TeamSync ka core feature!


---

### Day 3 (Part 4) — Workspaces, Memberships & Roles (2026-12-27)

**Phase:** Phase 1 — TeamSync (Core Collaboration Foundation)

#### Kya kiya aur kyu kiya?
- **`prisma/schema.prisma` mein `Role` enum, `Workspace`, aur `Membership` tables add kiye:**
  - **`enum Role` (`ADMIN`, `MEMBER`, `VIEWER`):** Taaki DB khud koi galat typo (`"admn"`, `"owner"`) reject kar de.
  - **`role` ko `User` table par kyu nahi rakha?** Kyunki ek hi user Workspace A mein `ADMIN` ho sakta hai aur Workspace B mein `VIEWER`! Isliye **`Membership` join table** banaya (`User` ↔ `Workspace`).
  - **`@@unique([userId, workspaceId])`:** Ek user same workspace mein 2 baar join nahi kar sakta.
  - **`role @default(MEMBER)`:** Default kabhi `ADMIN` nahi rakha!
  - `onDelete: Cascade` lagaya aur `npx prisma db push` se Neon DB mein sync kiya.
- **`src/middlewares/role.middleware.js` (`requireWorkspaceRole(...allowedRoles)`):**
  - Reusable server-side guard — har workspace/task/invite/document route par yahi lagega.
  - Exact request order: `authMiddleware` ("kaun ho?") → `requireWorkspaceRole` ("allowed ho?") → `Zod` ("data sahi hai?") → `Prisma` (DB).
  - Non-member ya galat role par **`403 Forbidden`**.
- **5 Workspace APIs (`src/controllers/workspace.controller.js` + `src/routes/workspace.routes.js`):**
  - `router.use(authMiddleware)` top par laga hai, to bina login koi route nahi khulta (`401`).
  - `POST /api/workspaces` — Prisma **nested write** se atomically workspace + creator ki `ADMIN` membership banti hai (bina Admin wala workspace kabhi nahi ban sakta).
  - `GET /api/workspaces` — sirf logged-in user ke apne workspaces (`myRole` + `memberCount`).
  - `GET /api/workspaces/:workspaceId` — workspace details + members list (bina `passwordHash`).
  - `PATCH /api/workspaces/:workspaceId/members/:userId/role` (`ADMIN` only) — member role change.
  - `DELETE /api/workspaces/:workspaceId/members/:userId` (`ADMIN` only) — member remove.
- **Last Admin Guardrail:**
  - Workspace ke aakhri `ADMIN` ko na **demote** kiya ja sakta hai (`400`) aur na **remove** kiya ja sakta hai (`400`)!
- **`src/app.js`:** `app.use("/api/workspaces", workspaceRoutes);` mount kiya.
- **Postman mein 6/6 tests pass kiye:** Create (`201`), List (`200`), Details (`200`), Last Admin Demote (`400`), Last Admin Remove (`400`), Fake Workspace (`403`).

#### Aaj jo cheezein / errors seekhe (Next project mein yaad rakhna!)
- **`prisma/schema.prisma` duplicate model error (`P1012`):** File mein models duplicate ho gaye the + `User.memberships` relation missing tha → schema clean karke `npx prisma db push` pass hua.
- **Team Git habit:** Push karne se pehle (ya kaam start karte hi) **`git pull origin main`** run karne se teammate conflicts avoid hote hain!
- **Vim editor (`git rebase --continue`):** `Esc` → `:wq` → `Enter` se save & exit hota hai.

#### Agla Step (Day 4)
- **Team Invites:** Email invite (`Pending` / `Accepted`), bina account walon ka sign-up par auto-join, expiring & revocable WhatsApp invite link, aur rule ki **link se join hone par role kabhi `ADMIN` nahi hoga**!


---

### Day 3 (Part 5) — Backend/Frontend Folder Split, CORS & Tailwind Setup (2026-12-27)

**Phase:** Phase 1 — TeamSync (Frontend Foundation Ready)

#### Kya kiya aur kyu kiya?
- **Project ko 2 clean folders mein split kiya:**
  - `backend/` — `src/`, `prisma/`, `server.js`, `package.json`, `.env`, `.env.example` sab ek saath shift kiya.
  - `frontend/` — naya React + Vite app setup kiya.
  - **Kyu?** Backend aur frontend alag rakhne se deployments (Render + Vercel) aur dependencies bilkul clean rehte hain.
  - Saare relative `require(...)` paths check kiye — kyunki sab files ek saath move hui thi, ek bhi import change nahi karna pada!
- **`.gitignore` update kiya:**
  - `node_modules/`, `.env`, `.env.local`, aur `dist/` add kiye (dono `backend/` aur `frontend/` ke liye automatically kaam karega).
- **`backend/src/app.js` mein `cors` add kiya:**
  - `cors({ origin: process.env.CLIENT_URL || "http://localhost:5173", credentials: true })`
  - **Kyu?** `credentials: true` ke bina browser `httpOnly` JWT cookie ko `localhost:5173` ↔ `localhost:3000` ke beech nahi bhejta!
- **`frontend/` mein minimal React + Vite + Tailwind CSS v4 setup kiya:**
  - `vite.config.js` mein `@tailwindcss/vite` plugin aur `src/index.css` mein sirf `@import "tailwindcss";` (zero extra config file!).
  - `frontend/.env` (`VITE_API_URL` + `VITE_GOOGLE_CLIENT_ID`) aur `frontend/.env.example` add kiye.
  - `src/App.jsx` mein basic Tailwind test card rakha.

#### Yaad rakhne wali chhoti baatein
- Ab backend & Prisma commands **`cd backend`** karke run karne hain (`npm run dev`, `npx prisma studio`, `npx prisma db push`).
- Frontend commands **`cd frontend`** karke run karne hain (`npm run dev`).
- First time `backend/` mein `npm install cors` aur `frontend/` mein `npm install` (React, Router, Google OAuth, Vite, Tailwind) run karna hai.

#### Agla Step (Tomorrow — Day 4)
- **Simple Auth + Workspace Frontend:** Landing Page, Register, Login (Real Google button!), OTP Verification, Forgot/Reset Password, aur Protected Dashboard!


---

### Day 3 (Part 6) — Auth Security Hardening (Fixes 1–10) (2026-12-27)

**Phase:** Phase 1 — TeamSync (Current Actual Behavior)

> **Note:** Below overrides the earlier Day 2 / Day 3 prototype behavior wherever responses changed (e.g., `login` now returns generic `401` instead of `423`/`400`, `verify-otp` returns generic `400` instead of `429`/`200`, and `register` now sends an OTP asynchronously).

#### What Was Implemented
1. **Token Revocation (`tokenVersion`):**
   - Added `tokenVersion Int @default(0)` to `User` in `backend/prisma/schema.prisma`.
   - Included `tokenVersion` in every JWT (`login` & `googleAuth`), verified strictly in `authMiddleware` (omitted from `req.user`), and incremented on `resetPassword`. Legacy JWTs missing a numeric `tokenVersion` are rejected with `401`.
2. **Google Linking Takeover Protection & Verified Reset:**
   - When Google OAuth links to an existing account with `emailVerified === false`, a transaction sets `googleId`, `emailVerified: true`, `passwordHash: null`, increments `tokenVersion`, and deletes that user's `emailOtps` and `passwordResetTokens`.
   - Already-verified accounts keep their `passwordHash` and active sessions when linking Google.
   - `resetPassword` also sets `emailVerified: true`.
3. **Rate Limiting, OTP Cooldown/Cap & `trust proxy`:**
   - Added `backend/src/middlewares/rateLimit.middleware.js` using `express-rate-limit` (IPv6-safe `ipKeyGenerator`) limiting by **IP and normalized email** on `login`, `register`, `forgot-password`, `reset-password`, `send-otp`, and `verify-otp`.
   - `sendOtp` now **invalidates** previous unused OTPs (`usedAt = now`) instead of deleting them so history powers a **60s resend cooldown** and **24h daily cap (5 OTPs/day)** while returning the exact same generic `200` message.
   - `TRUST_PROXY` accepts only an explicit non-negative integer hop count (default `0`, **never** `"true"`).
   - **Calibrating `TRUST_PROXY` for Vercel → Render:** after deploying, temporarily set `ENABLE_IP_DEBUG="true"`, hit `GET /api/debug/ip` to inspect `ip`, `ips`, and `xForwardedFor`, set `TRUST_PROXY` to the exact hop count, then set `ENABLE_IP_DEBUG="false"` immediately.
4. **Race Conditions Fixed:**
   - `login`: atomic `failedLoginAttempts: { increment: 1 }`, conditional lock update, expired-lock atomic clear, and conditional reset on valid password (rejecting if locked concurrently during `bcrypt.compare`).
   - `verifyOtp`: atomically claims one attempt via `updateMany` (`usedAt: null`, `expiresAt > now`, `attempts < 5`) *before* `bcrypt.compare`, then consumes the OTP via conditional `updateMany` inside an interactive `prisma.$transaction(async (tx) => ...)`.
   - `resetPassword`: consumes the reset token via conditional `updateMany` (`usedAt: null`, `expiresAt > now`) inside an interactive transaction and proceeds only if `count === 1`.
5. **Email Enumeration Protection:**
   - `login`: runs a dummy `bcrypt.compare` against a precomputed hash for unknown, Google-only, and **locked** accounts (even if the submitted password is correct!) and returns the identical `401 { "error": "Invalid email or password" }` in every case.
   - `verifyOtp`: returns the identical `400 { "error": "Invalid or expired OTP" }` for unknown, already verified, wrong, expired, and over-limit cases.
   - `register`: intentionally keeps `409 Conflict`.
6. **Email Delivery (Resend HTTP API):**
   - Added `backend/src/utils/email.js` using `resend` (no SMTP). Env vars documented in `backend/.env.example`: `RESEND_API_KEY`, `EMAIL_FROM`, `CLIENT_URL`.
   - `register` now creates an initial OTP atomically and calls `sendOtpEmail` **fire-and-forget** (response never waits for delivery). `forgotPassword` and `sendOtp` also send asynchronously.
   - Plain OTPs and reset tokens/links are logged **only** when `NODE_ENV === "development"`.
7. **Email Verification Enforcement:**
   - Added `backend/src/middlewares/verified.middleware.js` (`requireVerifiedEmail`, returns `403` when `!req.user.emailVerified`).
   - Applied to all `/api/workspaces` routes (`router.use(authMiddleware, requireVerifiedEmail)`).
   - **Rule for future features:** invite acceptance and auto-join endpoints **must** also apply `requireVerifiedEmail`.
8. **Deployment Cookies & Same-Origin `/api` Proxy:**
   - Auth cookie keeps `httpOnly: true`, `sameSite: "lax"`, `secure: process.env.NODE_ENV === "production"`, `maxAge: 7 days`.
   - Added `/api` dev proxy to `frontend/vite.config.js` (`http://localhost:3000`).
   - Added `frontend/vercel.json` rewrite template (`/api/:path*` → Render backend placeholder + SPA fallback).
   - **Frontend rule:** call relative paths like `/api/auth/login` with `credentials: "include"` so cookies stay first-party in both Vite dev and Vercel production.
9. **Helmet:**
   - Mounted `app.use(helmet())` in `backend/src/app.js`.
10. **Automated Security Tests (`Vitest` + `Supertest`):**
    - Added `backend/vitest.config.js`, `backend/tests/dbGuard.js` (aborts if `TEST_DATABASE_URL` is missing or resolves to the same DB as `NEON_URI`, including **pooled vs direct** Neon URLs by stripping `-pooler`), and `backend/tests/auth.security.test.js` covering fixes 1–9 including parallel `Promise.all` race tests, with Resend and Google verification mocked.
    - Added `"test": "vitest run"` script to `backend/package.json`.

#### Frontend Checklist for Unverified Users
Because `register` does **not** log users in and workspace routes return **`403`**:
1. After `POST /api/auth/register` (`201`), redirect the user to `/verify-otp` (passing their email in state/query, never a password).
2. Show a 6-digit OTP input calling `POST /api/auth/verify-otp` and a **Resend OTP** button calling `POST /api/auth/send-otp` (disable the resend button for 60 seconds in UI to match the backend cooldown; handle generic `200` calmly without revealing account state).
3. After `verify-otp` succeeds (`200`), redirect to `/login` so they sign in cleanly.
4. If an unverified user logs in via email/password (`user.emailVerified === false` in `/login` or `/me`), show a **"Verify your email"** banner/redirect to `/verify-otp` instead of opening workspace screens.
5. On any `403` from `/api/workspaces/*` (or future invite acceptance / auto-join routes) with an unverified user, redirect them to `/verify-otp` (while showing normal permission errors for verified users who lack a workspace role).
6. For Google Sign-In users (`emailVerified: true`), skip OTP and go straight to `/dashboard`.


---

### Day 4 — Auth + Dashboard Frontend & Gmail SMTP Fallback (2026-12-30)

**Phase:** Phase 1 — TeamSync (Frontend UI + Email Delivery)

#### Kya kiya aur kyu kiya?
- **Complete Auth + Dashboard Frontend banaya (`frontend/`, Tailwind CSS v4 + React Router):**
  - Clean cool-light Swiss minimal design system inspired by `pengon.dev` (`#f2f3f5` canvas grid, white hairline-bordered cards, `#0f1f3d` navy ink, `#2563eb` bright blue CTAs, `Geist` + `Instrument Serif` italic + `Geist Mono`).
  - **Relative `/api/...` URLs only** (`frontend/src/lib/api.js`) with `credentials: "include"` — zero hardcoded `localhost:3000`, so `httpOnly` JWT cookies work cleanly through Vite's dev proxy and Vercel production rewrites.
- **Pages & Flows Built:**
  - `/` (`LandingPage.jsx`) — Hero with halftone dot accents, framed TeamSync + IntelliDocs preview window, capabilities, RAG pipeline, security guarantees, FAQ accordion, and CTA/footer.
  - `/register` (`RegisterPage.jsx`) — `POST /api/auth/register` → redirects to `/verify-otp` passing only email (never password), plus real Google button.
  - `/verify-otp` (`VerifyOtpPage.jsx`) — 6-digit OTP input (`OtpInput.jsx` with paste/autofill/arrow navigation), `POST /api/auth/verify-otp`, and `POST /api/auth/send-otp` with **60s resend cooldown**. Redirects to `/login` after verification (or `/dashboard` if already logged in).
  - `/login` (`LoginPage.jsx`) — `POST /api/auth/login` + real Google button (`GoogleAuthButton.jsx`). Unverified email users redirect to `/verify-otp`; Google/verified users go straight to `/dashboard`.
  - `/forgot-password` & `/reset-password` — Generic non-enumerating recovery request and token-based password reset (with `?token=...` parsing and confirmation).
  - `/dashboard` (`DashboardPage.jsx`) — Protected by `ProtectedRoute.jsx` (blocks unauthenticated & unverified users). Shows TeamSync / IntelliDocs overview + live workspace management (`GET/POST /api/workspaces`, `GET /api/workspaces/:id`, `PATCH` role, `DELETE` member with last-admin guardrail handling).
- **UI Polish:**
  - **Create Workspace Pop-up Modal (`CreateWorkspaceModal.jsx`):** Clicking **`+ New workspace`** opens a centered dialog over a dimmed/blurred backdrop with live character count, role permission summary cards (`ADMIN`, `MEMBER`, `VIEWER`), `Escape`/backdrop close, and scroll lock.
  - **Show/Hide Password Toggle (`PasswordInput.jsx`):** Reusable password input with `"Enter password"` placeholder and eye toggle across Login, Register, and Reset Password.
  - **Safe Google OAuth Wrapper (`GoogleAuthButton.jsx`):** Renders the live `@react-oauth/google` `<GoogleLogin />` button when `VITE_GOOGLE_CLIENT_ID` is set in `frontend/.env`, and falls back gracefully when unset.
- **Email Delivery — Gmail SMTP Fallback (`backend/`):**
  - Installed `nodemailer` and added optional `GMAIL_USER` / `GMAIL_APP_PASSWORD` (spaces auto-stripped) in `backend/src/config/config.js` and `backend/.env.example`.
  - Updated `backend/src/utils/email.js` with priority: **Gmail SMTP** (sends OTP & reset emails to *any* recipient in local dev without a verified custom domain) → **Resend HTTP API** fallback (recommended for production on Render) → dev warning fallback.
  - Added clean HTML templates for OTP verification and password reset emails while keeping the exact `{ sendOtpEmail, sendPasswordResetEmail }` export contract (tests remain compatible).

#### Aaj jo cheezein / gotchas seekhe (Next project mein yaad rakhna!)
- **Root vs folder `.env`:** Backend reads `backend/.env` (`GOOGLE_CLIENT_ID`, `GMAIL_USER`, `GMAIL_APP_PASSWORD`, `RESEND_API_KEY`, `NODE_ENV`), and Vite reads `frontend/.env` (`VITE_GOOGLE_CLIENT_ID`). `.env` changes require a **full server restart** (`Ctrl+C` → `npm run dev`; `nodemon` `rs` does not reload `.env`).
- **Google OAuth `no registered origin`:** Always add exact `http://localhost:5173` (no trailing `/`) under **Authorized JavaScript origins** (not Redirect URIs) in Google Cloud Console; disable Brave Shields on `localhost:5173` if it strips headers/cookies.
- **Resend free tier vs Gmail SMTP:** Without a verified domain, Resend (`onboarding@resend.dev`) rejects `@gmail.com` senders and only delivers to the Resend account owner email. For testing with any recipient locally, use Gmail SMTP with a **16-character App Password** (normal Gmail passwords are rejected by Google SMTP).
- **Email dev logs:** `backend/src/utils/email.js` checks `process.env.NODE_ENV === "development"` directly, so `NODE_ENV="development"` must be present in `backend/.env`.

#### Agla Step (Day 5)
- **Team Invites:** Email invite (`Pending` / `Accepted`), auto-join on sign-up, expiring & revocable WhatsApp invite links (never granting `ADMIN`).
- **Small UX polish:** Only start the 60s resend cooldown on `/verify-otp` when redirected from `/register` (not `/login`), and show a clean "Missing reset link" state when `/reset-password` is opened without `?token=...`.


---

### Day 4 (Part 2) — 9+/10 Auth Hardening, Option B Signup & 18/18 Passing Tests (2026-12-31)

**Phase:** Phase 1 — TeamSync (Auth Production-Hardened & Verified)

#### Kya kiya aur kyu kiya?
- **Option B — Email-First Signup (Pre-registration Hijack Fix):**
  - **Problem:** Agar koi attacker dusre ke email par apna password pehle register kar de aur real owner OTP verify kar de, to attacker ka password zinda reh jata tha.
  - **Solution:** `POST /api/auth/register` ab sirf `name + email` leta hai (`passwordHash: null`). Re-registering an unverified email purana `passwordHash` wipe karke `tokenVersion` badhata hai aur OTP resend karta hai (60s cooldown + 5/24h cap ke andar). `verify-otp` par bhi legacy `passwordHash` wipe hota hai aur `PasswordResetToken` reuse karke 15-min single-use `httpOnly` `setPasswordToken` cookie (`path: "/api/auth"`) milta hai. Naya `POST /api/auth/set-password` cookie consume karke atomically password set karta hai aur `tokenVersion + 1` karta hai.
  - Frontend updates: `RegisterPage.jsx` (email-first), `VerifyOtpPage.jsx` (redirects to `/set-password`), new `SetPasswordPage.jsx`, `App.jsx`.
- **Google Linking Domain Check (`@gmail.com` ya `payload.hd`):**
  - Pehle `googleId` se lookup hota hai. Agar email existing account se match kare aur na `@gmail.com` ho aur na Google Workspace (`payload.hd`) ho → `403` clear message ke saath refuse!
- **`PROXY_SECRET` + Vercel `routes` `transforms` + Security Headers:**
  - `frontend/vercel.json` mein `routes` + `transforms` lagaya jo har `/api/*` request mein `x-proxy-secret: $PROXY_SECRET` header inject karta hai (+ security headers & SPA fallback).
  - `backend/src/middlewares/proxySecret.middleware.js` (`crypto.timingSafeEqual`) direct origin access block karta hai (`403`) jab `PROXY_SECRET` set ho; `config.js` production mein bina `PROXY_SECRET` ke start hone se mana kar deta hai.
- **`bcrypt` 72 UTF-8 Byte Check:**
  - Shared `passwordSchema` mein `Buffer.byteLength(value, "utf8") <= 72` lagaya (kyunki 20 emojis = 20 chars but 80 bytes!). `ResetPasswordPage.jsx` se misleading `maxLength={72}` hataya.
- **`POST /api/auth/logout-all`:**
  - Protected route jo `tokenVersion + 1` karke saare devices ke JWT turant revoke kar deta hai.
- **Unused `VITE_API_URL` removed** from `frontend/.env.example`.
- **Vitest v5 Fix & Full Test Run (Separate Neon `test` Branch):**
  - CommonJS `require("vitest")` crash fix karke `.mjs` (`import` + `createRequire`) par migrate kiya.
  - Added `tests/security.unit.test.mjs` (8 tests) and expanded `tests/auth.security.test.mjs` (10 tests).
  - **Result:** `Test Files 2 passed (2) | Tests 18 passed (18)` — saare Option B, race-condition `Promise.all`, proxy secret, 72-byte emoji, Google domain check, lockout, OTP cooldown/cap, aur rate limit tests green!

#### Aaj jo cheezein seekhe (Next project mein yaad rakhna!)
- **Security review discipline:** Docs se milne wale review ko hamesha actual code se verify karo, aur fix karne ke baad **separate test branch** par real integration + parallel race tests run karke proof lo.
- **Vercel `routes` vs `rewrites`:** Static `rewrites` custom secret header inject nahi kar sakte; `routes` + `transforms` (with `"env": ["PROXY_SECRET"]`) + `"continue": true` headers use hote hain — aur top-level `rewrites`/`headers` ko `routes` ke saath mix nahi karte.
- **Ownership & Attribution:** Public repo par real proof = timestamped Git history + `LICENSE` notice + `package.json`/`index.html` author metadata + apni asli code understanding!

#### Agla Step (Day 5)
- **Team Invites:** Email invite (`Pending` / `Accepted`), auto-join on signup, expiring & revocable WhatsApp invite link (never `ADMIN`, guarded by `requireVerifiedEmail`).
