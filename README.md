# TeamMind

> A team collaboration platform with a built-in AI knowledge base that answers questions strictly from your team's documents and shows exactly where every answer came from.

TeamMind combines two core capabilities in a single workspace:

- **TeamSync:** Workspaces, roles, invites, task management, nested task pages, comments, and real-time updates for developer teams.
- **IntelliDocs:** A unified document library with background RAG indexing where anyone in the workspace can ask questions and receive grounded answers with exact citations.

---

## Table of Contents

- [The Problem](#the-problem)
- [The Solution](#the-solution)
- [User Flow](#user-flow)
- [Features](#features)
  - [Authentication & Landing Page](#authentication--landing-page)
  - [Collaboration (TeamSync)](#collaboration-teamsync)
  - [Invites & Access Guardrails](#invites--access-guardrails)
  - [Task Management & Nested Workspace](#task-management--nested-workspace)
  - [Document Intelligence (IntelliDocs)](#document-intelligence-intellidocs)
  - [Single Unified Document Library](#single-unified-document-library)
- [How the AI Works (RAG)](#how-the-ai-works-rag)
- [Architecture](#architecture)
- [Tech Stack](#tech-stack)
- [Database Schema](#database-schema)
- [Engineering Highlights](#engineering-highlights)
- [Build Plan](#build-plan)
- [Results](#results)
- [Future Ideas](#future-ideas)
- [Why I Built This](#why-i-built-this)

---

## The Problem

Teams keep critical knowledge scattered across PDFs, specs, and notes. People waste time searching for information, and generic AI chatbots hallucinate answers with no verifiable proof.

## The Solution

A shared workspace where teams manage tasks and upload documents into one central library. Any authorized workspace member can ask a plain-language question and receive an answer grounded **only** in the team's documents — complete with the document name, page number, and exact source passage. If the answer isn't in the documents, TeamMind says **"I don't know."**

---

## User Flow

1. **Homepage:** Introduces TeamMind with clear **Sign Up** and **Log In** actions.
2. **Authentication:** Sign in with email/password or Google OAuth. Using the same email with both methods links to a single account automatically.
3. **Dashboard:** Simple entry screen highlighting the two main modules — **IntelliDocs AI** and **TeamSync** — powered by one shared workspace document library.
4. **Invite Team Members:** Invite via email (shows `Pending` / `Accepted` status) or share an expiring, revocable invite link (including easy sharing via WhatsApp). Users without an account join the workspace automatically after signing up.
5. **Create & Track Tasks:** Assign tasks with rich metadata, checklists, subtasks, and linked documents. Tasks move across **To Do → In Progress → Done**.
6. **Collaborate Inside a Task:** Open a Notion-style nested document workspace inside each task where authorized teammates can co-edit subpages, auto-save with version history, and leave comments.

---

## Features

### Authentication & Landing Page
- Public homepage introducing TeamMind with Sign Up and Log In entry points
- Email & password authentication with JWT stored in `httpOnly` cookies
- Google OAuth sign-in with **automatic account linking** (same email across Google and password maps to one account)
- Forgot password / reset password flow and secure logout
- Email OTP verification (`POST /api/auth/send-otp` and `POST /api/auth/verify-otp`)

### Collaboration (TeamSync)
- Create and manage workspaces and teams
- Role-based access control (**Admin**, **Member**, **Viewer**) enforced on the server
- **Viewers** have strict read-only access
- Real-time updates when someone edits a task or changes document status
- In-app **notifications** (bell icon) when a task is assigned or updated
- Activity log with **cursor-based pagination**

### Invites & Access Guardrails
- Invite members by email with a default role that the team leader can change later
- Invite status tracking: `Pending` and `Accepted`
- Auto-join on sign-up for invited users who do not yet have an account
- Shareable invite links (e.g., via WhatsApp) with built-in security guardrails:
  - Invite links **expire** and can be **revoked** at any time
  - Joining via an invite link **always assigns `Member` or `Viewer` — never `Admin`**
  - The **last Admin** in a workspace cannot be removed or demoted

### Task Management & Nested Workspace
- **Task Board:** Moves through `To Do`, `In Progress`, and `Done`
- **Rich task fields:** Title, description & notes, status, assignee, priority, due date, tags, created by, created at
- **Checklist & subtasks** for breaking down work
- **Linked documents:** Attach workspace documents directly to a task (restricted strictly to documents the user already has permission to view so restricted files can never leak)
- **Delegated edit permissions:** Task assignees or admins can grant specific teammates permission to edit a task (e.g., allowing a collaborator to help update your task)
- **Notion-style task pages:** Every task includes a simple workspace page where teams can create multiple nested subpages as needed
- **Comments:** Team members can leave comments and feedback directly on tasks
- **Auto-save & version history:** Optimistic concurrency prevents two simultaneous edits from silently overwriting each other
- **Delete & archive:** Tasks can be archived or deleted based on role permissions

### Document Intelligence (IntelliDocs)
- Upload PDF and text documents to a workspace
- Background processing pipeline with live status updates: `Uploaded` → `Processing` → `Ready`
- Ask questions in plain language
- Answers are generated **only** from documents in the workspace that the user is allowed to access
- Every answer displays its **sources**: document name, page number, and the exact passage used
- Explicit fallback of **"I don't know"** when the documents do not contain the answer

### Single Unified Document Library
> **Design rule:** Keep **one library**. Every upload goes into **Workspace Documents**, and IntelliDocs searches those exact same files.

Two separate upload paths would cause duplicate files, double processing, and confusing permissions. Any upload button inside the AI panel or inside a task acts as a shortcut that saves the file into the same workspace document library.

---

## How the AI Works (RAG)

```mermaid
flowchart LR
    U[Upload PDF / Text] --> P[Parse Page by Page]
    P --> C["Chunk with Overlap (Doc & Page Metadata)"]
    C --> E[Generate Embeddings]
    E --> S[(PostgreSQL + pgvector)]

    Q[User Question] --> QE[Embed Question]
    QE --> R["Permission-Filtered Vector Search"]
    S --> R
    R --> L["LLM Answer Generation (Grounded Only in Chunks)"]
    L --> A["Answer + Citations or 'I don't know'"]
```

1. **Upload:** A user uploads a document into the workspace library.
2. **Parse:** Text is extracted page by page.
3. **Chunk:** Text is split into small overlapping chunks, each retaining its document ID and page number.
4. **Embed:** Each chunk is converted into a vector embedding representing its meaning.
5. **Store:** Embeddings and metadata are stored in PostgreSQL using `pgvector`.
6. **Ask:** The user's question is embedded with the same model.
7. **Retrieve:** The database runs similarity search filtered strictly to documents the user has permission to view.
8. **Answer:** An LLM generates an answer using **only** the retrieved chunks (or responds `"I don't know"`).
9. **Cite:** The API returns the answer alongside the exact chunks used so the UI displays document name, page, and passage.

---

## Architecture

```mermaid
flowchart TB
    Client[React + Vite Frontend]
    Server[Express + Socket.io Server]
    Queue[Redis + BullMQ Queue]
    Worker["Background Worker (Parse -> Chunk -> Embed -> Store)"]
    DB[("PostgreSQL + pgvector (Prisma ORM)")]
    AI["Embeddings Model & LLM API"]

    Client <-->|"REST API + WebSocket"| Server
    Server -->|"Auth, Workspaces, Invites, Tasks, Pages"| DB
    Server -->|Enqueue Upload Job| Queue
    Queue --> Worker
    Worker --> AI
    Worker --> DB
    Server <-->|Embed Query & Generate Answer| AI
    Server -.->|Live Task & Upload Status| Client
```

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Frontend | React, Vite |
| Backend | Node.js, Express |
| Real-time | [Socket.io](https://socket.io) |
| Database | PostgreSQL, Prisma, pgvector |
| Queue & Cache | Redis, BullMQ |
| AI | OpenAI API (Phase 2) → custom trained model (Phase 3) |
| Auth | JWT (`httpOnly` cookies), Google OAuth |
| Validation & Security | Zod, Helmet, rate limiting |
| Testing | Vitest or Jest, k6 (load testing) |
| Deployment | Vercel (frontend), Render (backend), Neon (database) |

---

## Database Schema

Main tables planned for TeamMind:

| Table | Key Fields |
| --- | --- |
| **User** | `id`, `name`, `email`, `passwordHash` (nullable for OAuth-only), `googleId` |
| **Workspace** | `id`, `name`, `createdAt` |
| **Membership** | `id`, `userId`, `workspaceId`, `role` (`ADMIN`, `MEMBER`, `VIEWER`) |
| **Invite** | `id`, `workspaceId`, `email` / `token`, `role`, `status` (`PENDING`, `ACCEPTED`), `expiresAt`, `revokedAt` |
| **Task** | `id`, `workspaceId`, `title`, `description`, `status` (`TODO`, `IN_PROGRESS`, `DONE`), `priority`, `assigneeId`, `createdById`, `dueDate`, `tags`, `version`, `archivedAt` |
| **TaskPermission** | `taskId`, `userId`, `canEdit` (delegated edit access) |
| **TaskPage** | `id`, `taskId`, `parentPageId`, `title`, `content`, `version`, `updatedAt` |
| **TaskComment** | `id`, `taskId`, `authorId`, `body`, `createdAt` |
| **TaskChecklistItem** | `id`, `taskId`, `title`, `completed`, `order` |
| **Document** | `id`, `workspaceId`, `name`, `status` (`UPLOADED`, `PROCESSING`, `READY`), `uploadedById` |
| **TaskDocument** | `taskId`, `documentId` (links permitted workspace docs to a task) |
| **Chunk** | `id`, `documentId`, `pageNumber`, `text`, `embedding` (`vector`) |
| **QuestionLog** | `id`, `userId`, `workspaceId`, `question`, `answer`, `sources` |
| **Notification** | `id`, `userId`, `type`, `payload`, `readAt`, `createdAt` |
| **ActivityLog** | `id`, `workspaceId`, `actorId`, `action`, `entityType`, `entityId`, `createdAt` |

---

## Engineering Highlights

Interview talking points and correctness guarantees baked into the design:

| Problem | How TeamMind Solves It |
| --- | --- |
| **Access control** | Roles enforced on the server; vector search and linked documents are filtered strictly by what the user can view. |
| **Invite & admin safety** | Invite links expire and can be revoked, never grant `Admin`, and the last workspace `Admin` cannot be removed. |
| **Unified source of truth** | One workspace document library eliminates duplicate uploads, double indexing, and inconsistent permissions. |
| **Concurrency** | Tasks and pages use a `version` field with auto-save and version history so concurrent edits never silently overwrite each other. |
| **Real-time reliability** | Task edits, notifications, and document processing statuses sync over Socket.io and recover after dropped connections. |
| **Scale** | Document parsing, chunking, and embedding run asynchronously via BullMQ + Redis so uploads never block the API server. |
| **Performance** | Database indexes, cursor-based pagination, caching for repeated questions, and measured response times. |
| **Security** | Zod validation, Helmet, rate limiting, `httpOnly` JWT cookies, unified OAuth/password account linking, and file type/size checks. |
| **Trust in AI** | Every answer is grounded in retrieved chunks with document/page/passage citations and an explicit `"I don't know"` fallback. |

---

## Build Plan

| Phase | Scope | Goal |
| --- | --- | --- |
| **Phase 1: TeamSync Only** | Auth (email/password + Google OAuth), workspaces, roles, invites, tasks, board flow, nested pages, comments, notifications & real-time updates (no IntelliDocs yet) | Ship a rock-solid collaboration platform first |
| **Phase 2: IntelliDocs (OpenAI API)** | Unified document upload, background processing (BullMQ + Redis), OpenAI embeddings, `pgvector` search, cited RAG answers with `"I don't know"` fallback | Add reliable, grounded AI Q&A quickly using a proven API |
| **Phase 3: Custom AI Model** | Replace the OpenAI API with our own trained/fine-tuned model for IntelliDocs, benchmark quality, citation accuracy & latency against Phase 2 | Own the full AI pipeline end to end |

> **Rule of thumb:** Finish and test each phase before moving to the next. That way every layer is solid, understood, and measurable (e.g., comparing Phase 3's custom model directly against Phase 2's OpenAI baseline).

---

## Results

> Fill in after testing — only record numbers you have measured yourself.

| Metric | Value |
| --- | --- |
| Documents processed | TBD |
| Average answer time | TBD ms |
| Concurrent users tested | TBD |
| Answers with correct citations in test set | TBD / TBD |

---

## Future Ideas

- Highlight the exact cited passage directly inside the original document viewer
- Support additional file types (`.docx`, slide decks)
- Persistent chat history per workspace
- Thumbs up / thumbs down feedback buttons to rate answers
- Socket.io Redis adapter to scale across multiple server instances

---

## Why I Built This

I wanted a project where the hard part is **correctness**, not just screens: permissions that can't leak, concurrent edits that don't collide, invite flows that can't be abused, and AI answers that can be verified directly against their sources.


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
