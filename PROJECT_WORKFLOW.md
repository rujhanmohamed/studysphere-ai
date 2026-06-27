# Project Workflow & Roadmap

## StudySphere AI

**Version:** 1.0
**Purpose:** A phased, sequential build plan from empty repository to production deployment. Each phase maps back to requirement IDs in [`SRS.md`](./SRS.md) so progress is always auditable against the spec.

---

## Table of Contents

1. [How to Use This Document](#1-how-to-use-this-document)
2. [Phase 0 — Project Setup & Foundations](#phase-0--project-setup--foundations)
3. [Phase 1 — Authentication & User Management](#phase-1--authentication--user-management)
4. [Phase 2 — Taxonomy, Study Plans & Tasks](#phase-2--taxonomy-study-plans--tasks)
5. [Phase 3 — Document Upload & Ingestion Pipeline](#phase-3--document-upload--ingestion-pipeline)
6. [Phase 4 — RAG & Conversational AI](#phase-4--rag--conversational-ai)
7. [Phase 5 — Quiz Generation & Evaluation](#phase-5--quiz-generation--evaluation)
8. [Phase 6 — Progress Tracking & Recommendations](#phase-6--progress-tracking--recommendations)
9. [Phase 7 — Study Rooms & Collaboration](#phase-7--study-rooms--collaboration)
10. [Phase 8 — Motivation, Polish & Hardening](#phase-8--motivation-polish--hardening)
11. [Phase 9 — Deployment & Production Readiness](#phase-9--deployment--production-readiness)
12. [Phase 10 — Post-Launch Stabilization](#phase-10--post-launch-stabilization)
13. [Overall Timeline View](#13-overall-timeline-view)

---

## 1. How to Use This Document

- Phases are **sequential by default** — each assumes the previous phase's milestone is reached. Where safe to parallelize (noted explicitly), you may overlap.
- "Estimated Difficulty" is relative (Low/Medium/High/Very High), not a time estimate — solo-developer pace varies too much for hour estimates to be meaningful; see [`DEVELOPMENT_GUIDE.md`](./DEVELOPMENT_GUIDE.md) for the actual step-by-step build instructions per phase.
- Every phase ends with a **Milestone** — a concrete, demoable state of the product.
- "Git Commit Suggestions" are illustrative conventional-commit-style messages marking natural checkpoints, not a mandate to commit at exactly those points.

---

## Phase 0 — Project Setup & Foundations

**Objectives:**
- Establish repository structure, tooling, and local dev environment parity (NFR-005).
- Stand up empty but runnable frontend and backend skeletons.

**Deliverables:**
- Git repository with `frontend/` and `backend/` scaffolds matching `SOFTWARE_ARCHITECTURE.md` §14.
- `docker-compose.yml` running PostgreSQL + backend + frontend locally.
- CI pipeline skeleton (lint + placeholder test job) on GitHub Actions.
- `.env.example` files for both frontend and backend.

**Prerequisites:** None.

**Estimated Difficulty:** Low

**Dependencies:** None.

**Milestone:** `docker compose up` brings up a backend returning `{"status": "ok"}` on a health-check route, and a frontend showing a placeholder landing page.

**Testing:**
- CI runs successfully on an empty/trivial test suite.
- Manual: confirm hot-reload works on both frontend and backend.

**Git Commit Suggestions:**
- `chore: initialize monorepo structure`
- `chore: add docker-compose for local dev`
- `ci: add GitHub Actions lint/test skeleton`

---

## Phase 1 — Authentication & User Management

**Objectives:** Implement registration, login, JWT issuance/refresh, and profile management (FR-001–007, SEC-001–003).

**Deliverables:**
- `users`, `refresh_tokens` tables + Alembic migration.
- `/auth/*` and `/users/me` endpoints per `API_SPECIFICATION.md`.
- Frontend auth pages (register, login, protected route guard).
- Password hashing (bcrypt/argon2), JWT issuance/validation middleware.

**Prerequisites:** Phase 0 complete.

**Estimated Difficulty:** Medium

**Dependencies:** None beyond Phase 0.

**Milestone:** A user can register, log in, see their profile on a protected page, and log out. Refresh token rotation works.

**Testing:**
- Unit tests: password hashing, JWT generation/validation, service-layer auth logic.
- Integration tests: full register → login → access protected route → refresh → logout flow.
- Security check: confirm protected routes reject missing/invalid/expired tokens (SEC-003).

**Git Commit Suggestions:**
- `feat(auth): add user model and migration`
- `feat(auth): implement register/login/refresh/logout endpoints`
- `feat(frontend): add auth pages and protected route guard`
- `test(auth): add auth flow integration tests`

---

## Phase 2 — Taxonomy, Study Plans & Tasks

**Objectives:** Implement the stream/subject/topic data model and core study-management features (FR-010–014, FUT-001 readiness).

**Deliverables:**
- `streams`, `subjects`, `topics` tables, seeded with Biological Science stream data.
- `study_plans`, `tasks` tables + endpoints.
- Frontend: study plan creation (manual), task list/calendar view.
- **AI-generated study plan** via Planner Agent (first AI feature in the build — introduces the LLM Gateway).

**Prerequisites:** Phase 1 complete (tasks/plans are user-owned).

**Estimated Difficulty:** Medium–High (introduces the AI layer for the first time)

**Dependencies:** Requires the LLM Gateway and provider abstraction (`AI_SYSTEM_DESIGN.md` §2) to be stood up here, since this is its first consumer.

**Milestone:** A logged-in student can create a manual task, and request an AI-generated study plan that produces a populated task list.

**Testing:**
- Unit tests: taxonomy seed data integrity, task CRUD service logic.
- Integration test: AI plan generation produces a valid, persisted plan + tasks (mock the LLM call in CI to avoid flaky/costly tests; a separate manual smoke test hits the real provider).
- Verify taxonomy is queried generically (no hardcoded "Biology" string in business logic) — this is the architectural check supporting FUT-001.

**Git Commit Suggestions:**
- `feat(db): add taxonomy tables and seed Biological Science stream`
- `feat(ai): add LLM gateway with provider abstraction`
- `feat(planner): implement AI study plan generation`
- `feat(tasks): add task CRUD endpoints and calendar UI`

---

## Phase 3 — Document Upload & Ingestion Pipeline

**Objectives:** Enable document upload, async text extraction, chunking, and embedding (FR-020–025, PERF-003).

**Deliverables:**
- `documents`, `document_chunks` tables.
- Object storage integration (S3-compatible).
- Async ingestion worker: extraction (PDF/DOCX/PPTX parsers + OCR fallback), chunking, embedding.
- `VectorStoreRepository` interface + ChromaDB implementation (dev).
- `/documents` endpoints per `API_SPECIFICATION.md`.
- Frontend: upload UI with processing-status indicator.

**Prerequisites:** Phase 1 complete. Can be developed in parallel with Phase 2 if capacity allows (no hard dependency between study plans and document upload).

**Estimated Difficulty:** High (multiple file formats, OCR, async processing are each individually fiddly)

**Dependencies:** Object storage account/bucket provisioned; OCR library/dependency installed.

**Milestone:** A student uploads a PDF; it appears as "processing" immediately, then transitions to "ready" with chunks visibly stored and embedded.

**Testing:**
- Unit tests: chunker output (chunk count/overlap correctness) per sample document.
- Integration tests: end-to-end upload → ingestion → chunk + embedding persisted, for at least one file of each supported type.
- Manual: test a genuinely messy handwritten-notes image to validate OCR fallback behavior and set realistic expectations.

**Git Commit Suggestions:**
- `feat(documents): add document upload endpoint and storage integration`
- `feat(ingestion): implement async extraction/chunking/embedding worker`
- `feat(vector): add VectorStoreRepository with Chroma backend`
- `feat(frontend): add upload UI with processing status`

---

## Phase 4 — RAG & Conversational AI

**Objectives:** Implement the Supervisor/Tutor/RAG agents, the LangGraph orchestration graph, and chat endpoints (FR-030–034, FR-041–042, AI-001–005).

**Deliverables:**
- LangGraph `GraphState` + main graph wiring (`AI_SYSTEM_DESIGN.md` §3, §12).
- Supervisor Agent (intent classification + routing).
- Tutor Agent and RAG Agent implementations with confidence-threshold branching.
- `chat_sessions`, `chat_messages` tables + `/chats/*` endpoints, with SSE streaming.
- Frontend: chat UI with streaming response rendering and source display.

**Prerequisites:** Phase 3 complete (RAG needs documents/chunks/vector store to exist).

**Estimated Difficulty:** Very High — this is the architectural core of the AI layer.

**Dependencies:** Phase 2's LLM Gateway; Phase 3's vector store and chunk data.

**Milestone:** A student can open a document, ask a question about it, and receive a grounded, source-attributed answer streamed into the chat UI — and receive an honest "insufficient information" response when asking about something not in the document.

**Testing:**
- Unit tests: confidence-threshold branching logic with mocked retrieval scores (both above and below threshold cases — directly testing AI-005).
- Integration tests: full chat flow against a seeded test document with known content.
- Golden-set evaluation: a small fixed set of Q&A pairs against a known test document, checked for reasonable answer quality on every change to RAG prompts (foundation for the future evaluation harness in `AI_SYSTEM_DESIGN.md` §15).
- Manual: deliberately ask an out-of-scope question to confirm the system does not hallucinate.

**Git Commit Suggestions:**
- `feat(ai): implement LangGraph state and supervisor routing`
- `feat(ai): implement RAG agent with confidence-threshold branching`
- `feat(chats): add chat session/message endpoints with SSE streaming`
- `feat(frontend): add streaming chat UI with source citations`
- `test(ai): add golden-set RAG evaluation cases`

---

## Phase 5 — Quiz Generation & Evaluation

**Objectives:** Implement Quiz Agent and the full generate → attempt → grade flow (FR-050–053, AI-006).

**Deliverables:**
- `quizzes`, `quiz_questions`, `quiz_attempts`, `quiz_answers` tables.
- Quiz Agent with structured output (validated JSON schema, retry-on-malformed-output per `AI_SYSTEM_DESIGN.md` §13).
- `/quizzes/*` endpoints including grading logic.
- Frontend: quiz-taking UI with immediate scored feedback and explanations.

**Prerequisites:** Phase 3 complete (quizzes generated from documents) — topic-based generation can use Phase 2's taxonomy alone if document-based generation isn't ready yet.

**Estimated Difficulty:** Medium–High (structured-output reliability is the main risk)

**Dependencies:** LLM Gateway, output parser/validation utilities.

**Milestone:** A student generates a 10-question quiz from an uploaded document, attempts it, and sees a score with per-question explanations.

**Testing:**
- Unit tests: output parser correctly validates/rejects malformed quiz JSON; grading logic correctness for both MCQ and short-answer.
- Integration test: generate → attempt → grade end-to-end.
- Stress test: generate quizzes from a deliberately short/sparse document to confirm graceful degradation (e.g., fewer questions, not an error).

**Git Commit Suggestions:**
- `feat(quiz): add quiz/question/attempt models and migrations`
- `feat(ai): implement quiz agent with structured output validation`
- `feat(quiz): add generate/attempt/grade endpoints`
- `feat(frontend): add quiz-taking UI with scored feedback`

---

## Phase 6 — Progress Tracking & Recommendations

**Objectives:** Implement deterministic weak-area scoring, dashboard, and the Recommendation Agent (FR-060–062, FR-070–071, AI-007).

**Deliverables:**
- `weak_areas`, `progress_snapshots` tables + nightly aggregation job.
- Progress Analysis "agent" (pure computation, no LLM — per `AI_SYSTEM_DESIGN.md` §10).
- Recommendation Agent consuming Progress Analysis output.
- `/progress/*`, `/recommendations/*` endpoints.
- Frontend: dashboard with stats, weak-area list, and revision recommendations.

**Prerequisites:** Phase 5 complete (weak areas are derived from quiz attempt history); some task-completion signal from Phase 2 is also used.

**Estimated Difficulty:** Medium

**Dependencies:** A documented, agreed-upon weak-area scoring formula (define and write down before implementing — see `DEVELOPMENT_GUIDE.md`).

**Milestone:** After taking a few quizzes, a student sees an accurate weak-area list on their dashboard and a ranked revision recommendation.

**Testing:**
- Unit tests: scoring formula against hand-computed expected values for known input data (critical — this must be verifiably correct, not just "looks reasonable").
- Integration test: nightly aggregation job populates `progress_snapshots` correctly for a seeded test student.
- Manual: verify dashboard numbers match manually-computed expectations from raw quiz/task data.

**Git Commit Suggestions:**
- `feat(progress): add weak-area scoring formula and snapshot job`
- `feat(ai): implement recommendation agent`
- `feat(progress): add dashboard and recommendation endpoints`
- `feat(frontend): add progress dashboard UI`

---

## Phase 7 — Study Rooms & Collaboration

**Objectives:** Implement study rooms, membership, real-time-ish chat, and in-room AI assistance (FR-080–083).

**Deliverables:**
- `study_rooms`, `room_memberships`, `room_messages` tables.
- `/study-rooms/*` endpoints, including AI-invocation within room context.
- Frontend: room creation/join UI, message feed (polling or WebSocket).

**Prerequisites:** Phase 4 complete (in-room AI reuses the Supervisor/Tutor/RAG graph).

**Estimated Difficulty:** Medium–High (real-time-ish UX adds complexity even without full WebSocket infrastructure)

**Dependencies:** Decide polling vs. WebSocket early (see `DEVELOPMENT_GUIDE.md` for trade-off discussion) — affects both frontend and backend implementation shape.

**Milestone:** Two test accounts join the same room, exchange messages, and successfully invoke the AI assistant with a response visible to both.

**Testing:**
- Integration tests: room creation, join-by-code, membership uniqueness constraint.
- Manual: two-browser-session test of real-time-ish message delivery and AI invocation.
- Security check: confirm a non-member cannot read or post to a private room (FR-082/083 authorization).

**Git Commit Suggestions:**
- `feat(rooms): add study room and membership models`
- `feat(rooms): add room CRUD, join, and messaging endpoints`
- `feat(ai): wire supervisor graph into room AI invocation`
- `feat(frontend): add study room UI`

---

## Phase 8 — Motivation, Polish & Hardening

**Objectives:** Implement the Motivation Agent, and broadly harden security/UX across all previous phases (FR-090–091, remaining SEC/NFR items).

**Deliverables:**
- Motivation Agent + scheduled trigger logic (inactivity detection, streak tracking).
- Security pass: rate limiting on auth and AI endpoints (SEC-008, AI-008), file upload validation hardening (SEC-005), authorization audit across all endpoints (SEC-004).
- UX pass: loading states, error boundaries, empty states across all features.
- Accessibility pass on core flows.

**Prerequisites:** Phases 1–7 functionally complete.

**Estimated Difficulty:** Medium (breadth, not depth — many small fixes across the whole app)

**Dependencies:** None new — this phase touches existing code.

**Milestone:** A full walkthrough of the SRS §9 Acceptance Criteria critical path succeeds without errors, and a basic security checklist (SEC-001–010) is verified item-by-item.

**Testing:**
- Full regression pass across all integration test suites from Phases 1–7.
- Manual security review checklist execution.
- Load test: synthetic traffic against PERF-001, PERF-002, PERF-004 targets.

**Git Commit Suggestions:**
- `feat(ai): implement motivation agent and trigger scheduler`
- `fix(security): add rate limiting to auth and AI endpoints`
- `fix(security): harden file upload validation`
- `chore: UX polish pass across feature modules`

---

## Phase 9 — Deployment & Production Readiness

**Objectives:** Move from local/staging to production deployment (`SOFTWARE_ARCHITECTURE.md` §12).

**Deliverables:**
- Production Dockerfile(s), finalized CI/CD pipeline (build → test → deploy on merge to `main`).
- Production PostgreSQL provisioned with backups.
- Qdrant Cloud provisioned; one-time migration/re-embedding of any existing dev data if applicable.
- Production secrets configured on hosting platform.
- Domain, HTTPS, monitoring/alerting configured.

**Prerequisites:** Phase 8 complete (hardening should precede public exposure).

**Estimated Difficulty:** Medium–High (first production deployment always surfaces environment-specific surprises)

**Dependencies:** Hosting accounts (Vercel, Railway, Qdrant Cloud, object storage) provisioned in advance.

**Milestone:** The platform is publicly reachable over HTTPS at a real domain, with monitoring confirming healthy status, and a successful end-to-end smoke test against production.

**Testing:**
- Smoke test of the full critical path (SRS §9) against the production environment specifically.
- Verify rollback procedure works (deploy a deliberately broken build to staging first, confirm CI catches it; or, in production, confirm previous deploy can be restored quickly).
- Confirm backups are actually restorable (not just "configured") — restore a backup into a scratch environment as a one-time verification.

**Git Commit Suggestions:**
- `ci: finalize production build and deploy pipeline`
- `chore: configure production environment variables and secrets`
- `docs: add production runbook`

---

## Phase 10 — Post-Launch Stabilization

**Objectives:** Monitor real usage, fix issues surfaced only under real student behavior, and begin executing the post-V1 roadmap.

**Deliverables:**
- Triaged bug list from real usage, prioritized and fixed.
- AI quality monitoring review (per `AI_SYSTEM_DESIGN.md` §13 logging) — check for systematic agent failures or low-confidence RAG patterns suggesting prompt or chunking tuning is needed.
- Cost review against the cost-control strategy (`AI_SYSTEM_DESIGN.md` §14) — confirm actual spend matches expectations.
- Kickoff planning for V1.5 features per [`FEATURE_ROADMAP.md`](./FEATURE_ROADMAP.md).

**Prerequisites:** Phase 9 complete, real users onboarded.

**Estimated Difficulty:** Variable (depends entirely on what real usage surfaces)

**Dependencies:** Sufficient usage data/time to be meaningful (suggest a minimum 2–4 week observation window before major roadmap decisions).

**Milestone:** A documented "Launch Retrospective" — what worked, what broke, what's prioritized next — feeding directly into `FEATURE_ROADMAP.md` V1.5 planning.

**Testing:** Ongoing regression suite maintenance; any production bug fix should add a corresponding test before being merged.

**Git Commit Suggestions:**
- `fix: address production issues from launch week`
- `docs: add launch retrospective`
- `chore: begin V1.5 planning`

---

## 13. Overall Timeline View

```mermaid
gantt
    title StudySphere AI — Phased Build Roadmap
    dateFormat  X
    axisFormat %s

    section Foundations
    Phase 0 Setup            :p0, 0, 1
    Phase 1 Auth             :p1, after p0, 2

    section Core Features
    Phase 2 Plans/Tasks      :p2, after p1, 2
    Phase 3 Upload/Ingestion :p3, after p1, 3

    section AI Core
    Phase 4 RAG/Chat         :p4, after p3, 3
    Phase 5 Quizzes          :p5, after p3, 2

    section Insights & Collaboration
    Phase 6 Progress/Recs    :p6, after p5, 2
    Phase 7 Study Rooms      :p7, after p4, 2

    section Launch
    Phase 8 Hardening        :p8, after p7, 2
    Phase 9 Deployment       :p9, after p8, 1
    Phase 10 Stabilization   :p10, after p9, 2
```

> Units are relative (not calendar weeks) — use this purely to visualize sequencing and parallelization opportunities (Phase 2 ∥ Phase 3; Phase 5 ∥ Phase 7's prerequisite chain), not as a committed schedule.
