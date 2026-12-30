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

## Developer Guide

For step-by-step setup, architecture decisions, security hardening history, problems faced and how they were solved, and the full day-by-day build log (in simple Hinglish), see **[DEVELOPER_GUIDE.md](./DEVELOPER_GUIDE.md)**.

---

## Author & License

Built by **Shlok Gupta** ([@LogicHymn](https://github.com/LogicHymn)) with collaborator **Vaibhav Sharma** ([@Vaibhav-185](https://github.com/Vaibhav-185)).

Copyright © 2026 Shlok Gupta (LogicHymn). See [LICENSE](./LICENSE) for usage terms.
