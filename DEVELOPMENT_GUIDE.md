# Development Guide

## StudySphere AI — A Step-by-Step Mentoring Guide

**Version:** 1.0
**How to read this document:** This is written as if I'm sitting next to you, pair-programming. I won't assume you've done this before. Each section explains **what** we're building, **why** we're building it that way, the **theory** behind it, then walks through **implementation**, **testing**, **common mistakes**, **debugging**, and **production considerations**. Follow it in order — each section assumes the previous one is done. It mirrors the phases in [`PROJECT_WORKFLOW.md`](./PROJECT_WORKFLOW.md).

---

## Table of Contents

1. [Before You Write Any Code](#1-before-you-write-any-code)
2. [Phase 0: Project Setup](#2-phase-0-project-setup)
3. [Phase 1: Authentication](#3-phase-1-authentication)
4. [Phase 2: Taxonomy, Study Plans & Tasks](#4-phase-2-taxonomy-study-plans--tasks)
5. [Phase 3: Document Upload & Ingestion](#5-phase-3-document-upload--ingestion)
6. [Phase 4: RAG & Conversational AI](#6-phase-4-rag--conversational-ai)
7. [Phase 5: Quiz Generation](#7-phase-5-quiz-generation)
8. [Phase 6: Progress & Recommendations](#8-phase-6-progress--recommendations)
9. [Phase 7: Study Rooms](#9-phase-7-study-rooms)
10. [Phase 8: Hardening](#10-phase-8-hardening)
11. [Phase 9: Deployment](#11-phase-9-deployment)
12. [General Debugging Mindset](#12-general-debugging-mindset)
13. [Best Practices Recap](#13-best-practices-recap)

---

## 1. Before You Write Any Code

**What we're doing:** Making sure you understand the shape of the system before touching a keyboard.

**Why:** The single biggest risk for a solo developer learning while building is starting to code before the mental model is solid, then discovering halfway through Phase 4 that an earlier decision (e.g., how documents are chunked) doesn't support what RAG needs. Re-read `SOFTWARE_ARCHITECTURE.md` once, fully, before starting. You don't need to memorize it — you need to know it exists and what each section covers, so when you hit a decision point you check the doc instead of guessing.

**Mental model to hold onto for this whole project:**

```
Browser → FastAPI route → Service (business logic) → Database / AI layer
```

If you ever find yourself writing business logic inside a route function, or calling the database directly from an AI agent, stop — that's a sign you've drifted from the architecture. It's an easy mistake under time pressure, and it's the #1 thing that makes a codebase hard to maintain solo.

---

## 2. Phase 0: Project Setup

### What we're building
An empty but runnable skeleton: a FastAPI backend, a React/Vite frontend, PostgreSQL via Docker, and a CI pipeline that does nothing useful yet except prove the pipes are connected.

### Why we build it this way
It's tempting to skip "boring" setup and jump to features. Don't. Discovering your Docker networking is broken *while* you're also debugging your first real feature multiplies the difficulty of both problems. Get the boring stuff working in isolation first.

### Theory: why Docker Compose for local dev
Docker Compose lets you describe "the backend needs Postgres" as a config file, not a paragraph in a README that goes stale. Anyone (including future-you in six months) can run `docker compose up` and get an identical environment. This directly satisfies NFR-005 (portability) from day one rather than retrofitting it later.

### Folder structure
Set up exactly the structure from `SOFTWARE_ARCHITECTURE.md` §14. Don't improvise variations yet — you can refactor later once you understand the codebase, but starting from the documented structure means every other document in this package stays accurate as a reference.

### Implementation steps

1. `git init`, create `.gitignore` (Node, Python, `.env`, `__pycache__`, `node_modules`, `.venv`).
2. Scaffold frontend: `npm create vite@latest frontend -- --template react-ts`.
3. Scaffold backend: create `backend/app/main.py` with a minimal FastAPI app exposing `GET /health`.
4. Write `docker-compose.yml` with three services: `db` (postgres:15), `backend`, `frontend`.
5. Write `.env.example` for both apps (see `README.md` for the variable list — copy it now, fill real values into your local `.env` later, never commit `.env`).
6. Add a GitHub Actions workflow that runs `npm install && npm run build` and `pip install && pytest` (even with zero real tests yet — an empty passing test suite still proves CI works).

### Testing
At this stage, "testing" means: can a stranger clone this repo and get it running in under 10 minutes by following your own README? Actually try this yourself in a fresh directory.

### Common mistakes
- Committing `.env` by accident. Double-check `.gitignore` *before* your first commit, not after.
- Hardcoding `localhost` for the database host instead of using the Docker Compose service name (`db`) — works locally outside Docker, breaks inside the `backend` container.
- Skipping CI setup "for now" — it never gets less annoying to add later; do it while the codebase is small.

### Debugging tips
If `docker compose up` fails with a port conflict, something else on your machine is already using 5432 or 8000 — change the host-side port mapping in `docker-compose.yml`, not the container-side one.

### Production considerations
None yet — but note that whatever environment variable names you choose now will appear in every later phase and in production secrets. Choose them carefully; renaming env vars later means touching every environment's configuration.

---

## 3. Phase 1: Authentication

### What we're building
Registration, login, JWT issuance, refresh token rotation, and a protected `/users/me` endpoint.

### Why authentication comes first
Every other feature in this app is scoped to a user (`user_id` on tasks, documents, quizzes...). Building those features before auth exists means either hardcoding a fake user ID everywhere (which you'll forget to remove) or building auth retroactively and having to retrofit ownership checks onto existing endpoints. Build it first.

### Theory: JWT access + refresh tokens

A JWT is a signed token the server can verify without a database lookup — that's what makes it fast for stateless auth. But if it never expires, a stolen token is a permanent compromise. The standard pattern:

- **Access token:** short-lived (we use 30 min), sent with every request, never stored server-side.
- **Refresh token:** longer-lived (7 days), used only to get a new access token, and **is** stored server-side (hashed) so it can be revoked (on logout, or if compromised).
- **Rotation:** every time a refresh token is used, issue a new one and invalidate the old. This limits the damage window if a refresh token leaks.

This is why `refresh_tokens` is a table, not just a JWT claim — you need the ability to revoke.

### Implementation steps

1. **Model first:** create the SQLAlchemy `User` and `RefreshToken` models exactly per `DATABASE_DESIGN.md` §4. Generate the Alembic migration (`alembic revision --autogenerate -m "add users and refresh tokens"`), **read the generated migration file before running it** — autogenerate is good but not infallible, especially with enums.
2. **Password hashing:** use `passlib` with bcrypt (or `argon2-cffi`). Never write your own hashing.
3. **Security utilities (`core/security.py`):** functions for `hash_password`, `verify_password`, `create_access_token`, `create_refresh_token`, `decode_token`.
4. **Dependency (`core/deps.py`):** a `get_current_user` FastAPI dependency that extracts the JWT from the `Authorization` header, decodes it, and loads the user — this is what every protected route will depend on.
5. **Service layer (`services/auth_service.py`):** `register_user`, `authenticate_user`, `issue_tokens`, `refresh_tokens`, `revoke_refresh_token`. Routes call these; routes contain no logic of their own.
6. **Routes (`api/v1/auth.py`, `api/v1/users.py`):** thin wrappers per `API_SPECIFICATION.md` §2–3.
7. **Frontend:** an `AuthContext`/hook wrapping login state, Axios interceptor that attaches the access token and automatically retries once on a 401 after refreshing, and a `ProtectedRoute` wrapper component.

### Testing
- Unit test `hash_password`/`verify_password` round-trip.
- Unit test JWT creation/decoding, including an expired-token case.
- Integration test the full HTTP flow: register → login → call `/users/me` with token → refresh → logout → confirm the old refresh token is now rejected.

### Common mistakes
- Storing the raw refresh token in the database instead of a hash of it — if your database leaks, raw tokens are immediately usable; hashed tokens are not.
- Forgetting to set `expires_in` consistently between what the JWT actually encodes and what you tell the frontend — leads to confusing "why did I get logged out early" bugs.
- Returning different error messages for "user not found" vs "wrong password" on login — this leaks which emails are registered. Return the same generic "invalid credentials" message for both.

### Debugging tips
If you get `401` on a route you're sure should work, log the decoded JWT payload server-side temporarily (never log raw tokens) to check expiry and claims — most "auth is broken" bugs are clock skew or a token that expired faster than you expected.

### Production considerations
Your JWT secret key must be a long random value generated specifically for production, set via the hosting platform's secrets, never reused from your local `.env.example`.

---

## 4. Phase 2: Taxonomy, Study Plans & Tasks

### What we're building
The stream/subject/topic data model, manual study plan/task CRUD, and your **first AI feature**: AI-generated study plans via the Planner Agent.

### Why taxonomy is data, not code
This is the single most important architectural decision for this project's stated goal of supporting multiple streams later. If you write `if subject == "Biology":` anywhere in your business logic, you've broken the architecture. Subjects are rows in a table; behavior never branches on which subject it is — only on its data (e.g., its topics).

### Implementation steps

1. Create `Stream`, `Subject`, `Topic` models per `DATABASE_DESIGN.md` §5. Write a seed script (`scripts/seed_taxonomy.py`) that inserts the Biological Science stream with Biology/Chemistry/Physics subjects and a reasonable topic list — this seed script is itself evidence the schema is stream-agnostic, since adding a second stream later means writing a second seed script, not touching the schema.
2. Implement `StudyPlan` and `Task` models + CRUD service methods + routes — straightforward layered CRUD, no AI yet. Get this fully working and tested before touching AI.
3. **Now introduce the LLM Gateway** (`ai/llm_gateway.py`). This is a focused, small module:
   ```python
   class LLMGateway:
       def __init__(self, chat_model: BaseChatModel):
           self.chat_model = chat_model

       async def generate(self, messages, **kwargs) -> str:
           # retry/backoff, caching, rate-limit check happen here
           ...
   ```
   Build this with **one** provider (Gemini via LangChain) but resist the urge to call the Gemini SDK anywhere else in the codebase — always through this gateway.
4. Implement the Planner Agent: takes subjects/exam date/hours, calls the gateway with a structured-output prompt, parses the result into `Task` rows.
5. Wire `POST /study-plans` with `generate: true` to call the Planner Agent, persist the result, and return it.

### Theory: why structured output, not free text
Asking an LLM to "write a study plan" and then trying to regex-parse the response is fragile — formatting drifts between calls. Instead, define a Pydantic schema for the expected output (a list of tasks with title/topic/due date) and use LangChain's structured output / output parser support so the LLM's response is validated against that schema. If it fails validation, retry once with an error message appended to the prompt before giving up.

### Testing
- Unit tests for plain CRUD (no AI) first — these should be fast and numerous.
- For the AI path, **mock the LLM Gateway in your test suite** so tests are fast, free, and deterministic. Write one separate, manually-run integration test that hits the real Gemini API, kept out of the default CI run (or run sparingly) since it costs money and can be flaky.

### Common mistakes
- Calling the AI provider directly from inside the Planner Agent instead of through the gateway — defeats the entire point of the abstraction, and you won't notice the cost until you try to swap providers later.
- Not validating the AI's output before saving it — a malformed date or missing field will crash silently or save garbage. Validate, and on failure return a clear `422`, never half-saved data.
- Hardcoding the seeded subject names anywhere outside the seed script.

### Debugging tips
When the AI-generated plan looks wrong, print/log the **exact prompt sent**, not just the response — most "the AI is being dumb" issues are actually "the prompt didn't say what I thought it said."

### Production considerations
Decide your model tier now (Section `AI_SYSTEM_DESIGN.md` §10) — plan generation is a good candidate for a stronger/more expensive model since it only runs occasionally per user, unlike chat which runs constantly.

---

## 5. Phase 3: Document Upload & Ingestion

### What we're building
Upload endpoint, object storage integration, and an async pipeline: extract text → chunk → embed → store in the vector database.

### Why processing must be async
A 20-page PDF can take real time to parse and embed. If your upload endpoint does this synchronously, the request hangs and the frontend has nothing to show but a frozen spinner for many seconds — bad UX and risks timeout errors. Instead: save the file, create a `documents` row with `status=processing`, return immediately, and do the actual work in the background.

### Implementation steps

1. Set up an object storage bucket (S3-compatible — Cloudflare R2 is a good low-cost choice). Write a small `StorageClient` wrapper (`upload`, `download`, `delete`) — another small abstraction, same principle as the LLM gateway: nothing else in the codebase should import the S3 SDK directly.
2. Implement `POST /documents`: validate file type/size (NFR-008), upload the raw bytes to storage, create the `documents` row, **enqueue an ingestion job**, return `202`.
3. For the background job, start simple: FastAPI's built-in `BackgroundTasks` is enough for V1 with a single backend instance. Only reach for Celery/`arq` + Redis when you actually need multiple worker processes (don't over-engineer this on day one — `SOFTWARE_ARCHITECTURE.md` §13 already documents the upgrade path for when you need it).
4. **Extraction:** use `pypdf`/`pdfplumber` for PDFs, `python-docx` for Word, `python-pptx` for slides. For images/handwritten notes, run OCR (e.g., `pytesseract` or a hosted OCR API) — set realistic expectations with yourself that handwriting OCR will sometimes be wrong; this is fine, it's flagged as "best effort" in the SRS assumptions.
5. **Chunking:** use LangChain's `RecursiveCharacterTextSplitter` with a chunk size (~600 tokens) and overlap (~75 tokens) — these are starting values; tune them once you see real retrieval quality in Phase 4.
6. **Embedding:** wrap the HuggingFace embedding model behind an `EmbeddingProvider` interface (same abstraction pattern again — you'll see this pattern is the backbone of the entire AI layer's maintainability).
7. **Storage:** insert `document_chunks` rows, then upsert vectors into ChromaDB (dev) via your `VectorStoreRepository`, tagging each vector with `user_id` and `document_id` metadata.
8. Update the `documents.status` to `ready` (or `failed` with a logged reason) when the job completes.

### Testing
- Unit test the chunker on a few real sample documents — check chunk count and that no chunk is empty/whitespace-only.
- Integration test the full pipeline against one real PDF, one DOCX, one PPTX — confirm `document_chunks` rows exist and vectors are queryable afterward.
- Test the failure path deliberately: upload a corrupted file and confirm `status=failed` with a sensible error, not a crashed worker.

### Common mistakes
- Forgetting to delete vectors when a document is deleted — leads to orphaned embeddings that can still be retrieved (a real privacy bug, not just untidy data).
- Using a different embedding model for ingestion vs. query time (easy to do accidentally if you change a config default) — silently destroys retrieval quality with no error message, just bad answers. Pin the model name in one config location.
- Not handling files with zero extractable text (e.g., a scanned PDF with no OCR fallback applied) — make sure this path produces a clear `failed` status, not a silent zero-chunk "ready" document that then mysteriously never returns RAG answers.

### Debugging tips
If retrieval quality is bad later (Phase 4), the bug is very often *here*, not in the RAG agent — print out the actual chunk text being retrieved for a known question and read it yourself; if the chunk text looks wrong/truncated/garbled, fix chunking before touching prompts.

### Production considerations
Set a real file size limit (NFR-008 default 25MB) and enforce it both client-side (fast feedback) and server-side (actual security boundary — never trust the client-side check alone).

---

## 6. Phase 4: RAG & Conversational AI

### What we're building
The LangGraph orchestration graph, Supervisor/Tutor/RAG agents, and the chat API with streaming.

### Why this is the hardest phase
You're combining four moving parts that each have their own failure modes: intent routing, vector search relevance, LLM generation, and streaming transport. Build and test them in isolation before wiring them together.

### Implementation steps — build bottom-up, not top-down

1. **Vector search first, alone.** Before any agent code, write a small script that embeds a test query and calls your `VectorStoreRepository.search()` directly. Read the actual chunks it returns for several test questions against a real uploaded document. Tune `top_k` and chunking (back in Phase 3) here if results look bad — don't write a single line of agent code until this step gives you sensible results.
2. **RAG Agent in isolation.** Write a function that takes a question + pre-fetched chunks and returns a generated answer. Test it directly (no graph, no API) against a few hardcoded question/chunk pairs.
3. **Confidence threshold.** Decide how you compute a confidence score from similarity results (e.g., average or max similarity of the top-k). Pick a starting threshold (0.6 is a reasonable starting point), and **write the branch as actual code**, not a prompt instruction — `if confidence < threshold: return insufficient_info_response` — see `AI_SYSTEM_DESIGN.md` §4.3. This is a structural guarantee, not a hope that the LLM behaves.
4. **Tutor Agent.** Simpler — just a prompt template and a gateway call, no retrieval.
5. **Supervisor / LangGraph wiring.** Now build the actual `GraphState` TypedDict and the graph: a classify node, conditional routing edges, the agent nodes you just built and tested individually, and a format node. Test the graph itself with a handful of example inputs covering each route.
6. **API layer.** `POST /chats/{id}/messages` — wire the graph invocation, persist the exchange, and implement SSE streaming. Get the **non-streamed** version fully correct first, then add streaming — debugging streaming and correctness simultaneously is much harder than doing them sequentially.
7. **Frontend.** Build the chat UI consuming the streamed response; show a distinct, honest UI state for the "insufficient information" response (don't just render it as a normal answer — visually signal "this wasn't found in your notes" so the student trusts the distinction).

### Theory: why test bottom-up here specifically
If you wire the full graph first and something looks wrong, you won't know if the bug is in retrieval, the prompt, the threshold, or the routing — four places to check at once. Testing each layer alone first means that by the time you wire the graph, you already trust three of the four pieces and only need to debug the wiring itself.

### Testing
- The golden-set evaluation mentioned in `PROJECT_WORKFLOW.md` Phase 4: write down 10–15 question/expected-answer-quality pairs against a real test document now, while the content is fresh in your mind — re-run this set any time you touch chunking, prompts, or the threshold value, to catch regressions.
- Explicitly test an out-of-document question and assert you get the "insufficient information" path, not a hallucinated answer. This is the single most important test in the entire project for user trust.

### Common mistakes
- Setting the confidence threshold too low "to be helpful" — leads to ungrounded answers being presented as grounded, which is worse than refusing to answer.
- Forgetting to scope vector search by `user_id` — a bug here is a privacy incident, not just a quality issue. Write a specific test with two different test users' documents to confirm cross-contamination is impossible.
- Building streaming before correctness — resist this, even though streaming feels like the "exciting" part.

### Debugging tips
Log three things on every RAG request during development: the question, the retrieved chunk texts + scores, and the final answer. Reading these three together is how you'll diagnose nearly every quality issue.

### Production considerations
Decide your model tier for generation vs. classification now — classification (cheap/fast model) happens on every single message; generation can afford a slightly more capable (and expensive) model since it's the part the student actually reads.

---

## 7. Phase 5: Quiz Generation

### What we're building
Quiz Agent with structured output, plus generate → attempt → grade endpoints.

### Why structured output is the central risk here
Unlike chat (where slightly-off prose is barely noticeable), a quiz with a malformed answer key is a broken feature the student will immediately notice. Treat output validation as the most important part of this phase.

### Implementation steps

1. Define a Pydantic schema for a generated quiz (list of questions, each with type, options if MCQ, correct answer, explanation).
2. Write the Quiz Agent prompt instructing the model to output **only** JSON matching that schema (include the schema description in the prompt itself).
3. Use a LangChain output parser (or manual `model_validate_json` with a try/except) to validate the response. On failure, retry once with the validation error appended to the prompt ("Your previous response was invalid because: ... Please correct and return valid JSON only."). On a second failure, return `422`.
4. Persist the validated quiz + questions.
5. Implement grading: for MCQ, exact match against `correct_answer`; for short answer, consider a simple normalized string match for V1 (case-insensitive, whitespace-trimmed) — flag this as a known limitation, not a silent bug, and consider an LLM-assisted grading upgrade later (see `AI_SYSTEM_DESIGN.md` §15 territory).

### Testing
- Unit test the schema validation with deliberately malformed sample JSON (missing field, wrong type) to confirm it's rejected, not silently accepted.
- Unit test grading logic against known answer/submission pairs, including edge cases (trailing whitespace, case differences).
- Integration test the full generate → attempt → grade flow.

### Common mistakes
- Trusting the LLM's `correct_answer` blindly when grading without ever having a human sanity-check a sample of generated quizzes — periodically read a few generated quizzes yourself, especially early on, to catch systematically wrong answer keys before students do.
- Not handling the case where a document is too short to generate the requested number of questions — return fewer questions with a note, not an error or duplicate/padded questions.

### Debugging tips
If quizzes "feel" low quality, check whether the underlying retrieved/source content passed to the agent is actually substantive — garbage in, garbage out applies doubly to structured generation tasks.

### Production considerations
Quiz generation is a good candidate for response caching if a student requests "another quiz from the same document" repeatedly in a short window without new content — but be careful not to cache *too* aggressively, since variety is part of the value of a quiz feature.

---

## 8. Phase 6: Progress & Recommendations

### What we're building
A deterministic weak-area scoring formula, a nightly aggregation job, and a Recommendation Agent that consumes the scores.

### Why this formula must be written down before coding it
"Weak area" needs a precise, defensible definition or you'll find yourself unable to explain to a confused student why a topic shows as weak. Write the formula in plain language and math *before* writing code:

> Example starting formula: for each topic, weakness_score = 100 − (weighted average of quiz accuracy on that topic over the last 30 days, weighted toward more recent attempts via exponential decay). A topic with no attempts in 30 days is excluded, not scored as 0% (no data ≠ failing).

Put whatever formula you actually choose into a comment block at the top of the scoring module — future-you (or a teammate later) needs to find this in 10 seconds, not reverse-engineer it from code.

### Implementation steps

1. Implement the scoring function as **pure Python, no LLM, no database I/O inside the function itself** — pass it the relevant attempt records, return scores. This makes it trivially unit-testable.
2. Wrap it in a service method that fetches the needed records and calls the pure function.
3. Write the nightly job (a simple scheduled script for V1 — cron, or a scheduled GitHub Action, or Railway's cron jobs; don't over-build this with a full task queue system yet) that computes `progress_snapshots` and `weak_areas` for all active students.
4. Build the Recommendation Agent: takes weak areas + exam date, asks the LLM to produce a ranked, explained revision priority list. This *is* an LLM call (unlike scoring) because phrasing a helpful, motivating recommendation is a genuinely generative task, not a deterministic calculation.
5. Build dashboard endpoints reading from `progress_snapshots`/`weak_areas` (fast reads from precomputed data, not expensive live joins).

### Testing
- This is the phase where unit tests matter most in the whole project: hand-compute the expected weakness score for a small synthetic dataset, and assert your function produces exactly that number. If you can't hand-verify it, you can't trust it, and neither can a student.
- Integration test the nightly job against seeded data.

### Common mistakes
- Letting "no data" and "0% score" look the same in the UI — handle the distinction explicitly (e.g., "not enough data yet" vs. an actual low score).
- Recomputing weak areas live on every dashboard request instead of reading the precomputed snapshot — fine at tiny scale, but builds in a performance problem you'll have to fix later anyway; just do it right now.

### Debugging tips
If a weak-area score looks wrong, query the raw `quiz_attempts` for that student/topic yourself and re-run the formula by hand — this phase is debuggable with arithmetic, which is a nice break from agent/prompt debugging.

### Production considerations
Monitor the nightly job's run time and failure status — a silently-failing nightly job means stale dashboards that nobody notices until a student complains their progress "isn't updating."

---

## 9. Phase 7: Study Rooms

### What we're building
Rooms, membership, message history, and AI invocation with room-shared context.

### Real-time decision point
You have two reasonable choices: **polling** (frontend re-fetches messages every few seconds) or **WebSockets** (true push). For V1, with a solo developer and modest concurrent usage, polling every 3–5 seconds is honestly fine and dramatically simpler to build, test, and deploy. Don't reach for WebSocket infrastructure until you have evidence polling is genuinely insufficient (e.g., user complaints about lag, or load that makes polling expensive). This is a deliberate "good enough" engineering choice, not a shortcut you should feel bad about.

### Implementation steps

1. Models + CRUD for `study_rooms`, `room_memberships`, `room_messages`.
2. Join-by-invite-code flow — generate a short random code on room creation, validate on join, enforce the membership uniqueness constraint.
3. Authorization: every room-scoped endpoint must check membership, not just authentication — write this check once as a reusable dependency, don't repeat it ad hoc per route.
4. AI invocation: when a message includes `invoke_ai: true`, pass the recent room message history (not just the single triggering message) into the existing Supervisor graph as context, so the AI's answer can reference what classmates already said.
5. Frontend: message feed with polling, a visible "AI is thinking" state during invocation (these calls take a few seconds, same as 1:1 chat).

### Testing
- Authorization test: confirm a non-member gets `403` on every room-scoped endpoint, not just message posting.
- Integration test: two seeded users, one room, confirm both see each other's messages and the AI response.

### Common mistakes
- Checking membership only on message *posting* but forgetting message *reading* — a private room that "private" only one direction is a real bug, not a theoretical one.
- Passing the entire room history unbounded into the AI prompt as the room grows — apply the same context-window discipline from `AI_SYSTEM_DESIGN.md` §8 here too.

### Debugging tips
If polling feels laggy in testing, check your polling interval before assuming something is architecturally wrong — this is the most common false alarm at this phase.

### Production considerations
If/when you do outgrow polling, the migration path is to introduce WebSockets *only* for the room-messages feature, not a platform-wide rewrite — keep that decision scoped.

---

## 10. Phase 8: Hardening

### What we're building
Nothing new feature-wise — this phase is about going back through everything you've built and tightening it.

### Why this phase exists as its own step
It's tempting to consider security/polish as something you do "along the way," but in practice, a dedicated pass catches things that get missed in the rush of building each feature (you were focused on making it *work*, not making it *safe* or *polished*, and that's a reasonable trade-off during feature-building — just don't skip coming back to it).

### Checklist to work through

- [ ] Walk every endpoint in `API_SPECIFICATION.md` and confirm it enforces ownership/membership where applicable (SEC-004) — write this down as you check each one off, it's easy to lose track.
- [ ] Add rate limiting (Redis-backed) to `/auth/*` and all AI-invoking endpoints (SEC-008, AI-008).
- [ ] Re-verify file upload validation actually inspects content, not just the filename extension (SEC-005).
- [ ] Add loading and error states to every frontend data-fetching view — specifically check what happens on a slow network and on a failed request, not just the happy path.
- [ ] Run a basic accessibility check (keyboard navigation, alt text on icons, color contrast) on the core flows.
- [ ] Run through the full SRS §9 acceptance criteria critical path yourself, end to end, as if you were a brand-new student.

### Testing
Run your entire existing test suite — this phase shouldn't add many new tests, but it's a good moment to check your test coverage isn't full of gaps you've been meaning to come back to.

### Common mistakes
Treating this phase as optional because "the demo works." A demo working once on your machine is a very different bar from a security/robustness pass.

### Production considerations
This phase directly is the production-readiness phase for correctness/safety; Phase 9 is the production-readiness phase for infrastructure. Don't skip to Phase 9 before finishing this checklist.

---

## 11. Phase 9: Deployment

### What we're building
Moving everything to real, public infrastructure.

### Implementation steps

1. Write production Dockerfiles (multi-stage builds — smaller final images, faster deploys).
2. Set up the GitHub Actions deploy job: on merge to `main`, build → run full test suite → only deploy if tests pass.
3. Provision production PostgreSQL with automated backups enabled from day one — not added "later."
4. Provision Qdrant Cloud; if you have meaningful dev data you want to keep, write a one-time migration script that re-embeds existing `document_chunks` into Qdrant (remember: re-embedding, not copying raw vectors, if you ever change embedding models between dev and prod).
5. Configure all secrets in the hosting platform's UI — go through your `.env.example` line by line and confirm every variable has a real production value set, not a leftover dev default.
6. Point your domain at the frontend deployment, confirm HTTPS is active (most platforms handle this automatically, but verify it).
7. Set up basic uptime monitoring/alerting (even a free-tier external uptime checker is far better than nothing).

### Testing
Run the full critical-path smoke test against the actual production URL, not staging, before telling anyone the platform is live.

### Common mistakes
- Discovering an environment variable was never set in production because it had a working default locally — this is exactly why Step 5 above says "go through line by line," not "spot check."
- Deploying without first confirming backups are restorable (see `PROJECT_WORKFLOW.md` Phase 9 testing notes) — do this once, deliberately, before launch.

### Debugging tips
If something works locally but not in production, the difference is almost always either an environment variable or a network/firewall rule — check those two things before suspecting your code.

### Production considerations
Write a short runbook for yourself: "if the site is down, check X, then Y, then Z" — future stressed-you at 11pm will thank past calm-you.

---

## 12. General Debugging Mindset

A few habits that apply across every phase of this project:

1. **Reproduce before you fix.** If you can't reliably reproduce a bug, you can't verify you've fixed it — you'll just be guessing.
2. **Check the boundary first.** Most bugs in this system live at a boundary: frontend↔backend (serialization mismatch), backend↔database (migration drift), backend↔LLM (prompt/parsing mismatch), backend↔vector store (embedding model mismatch). Check what's actually crossing the boundary (log the literal request/response) before assuming the logic on either side is wrong.
3. **For AI-specific bugs, separate "wrong because of bad input" from "wrong because of a bad prompt" from "wrong because of model variability."** Test the same prompt twice — if the output changes meaningfully between runs, you're looking at variability, not a deterministic bug, and the fix is prompt engineering or lowering temperature, not "debugging."
4. **Read your own logs like a stranger would.** If a log line wouldn't help someone else (or future-you) understand what happened, improve it now while the context is fresh, not during an incident later.

---

## 13. Best Practices Recap

A condensed list to keep visible while building:

- Routes call services; services contain logic; nothing calls the database or an LLM provider SDK directly except through their respective abstraction layer.
- Every new table needs an Alembic migration you've personally read, not just auto-generated and trusted blindly.
- Every AI agent should be testable by calling it directly with hardcoded input, without needing the full graph or a live API call.
- Anything non-deterministic (LLM output) gets validated before being persisted or returned; anything deterministic (scoring formulas) gets unit tested with hand-computed expected values.
- Mock external AI calls in your default test suite; keep a small, separate, manually-run suite for real-provider smoke tests.
- Ownership/authorization checks happen at the query level, not as an afterthought filter on already-fetched data.
- When in doubt about whether something belongs in this codebase the way you're about to build it, check `SOFTWARE_ARCHITECTURE.md` first — it was written precisely so you wouldn't have to re-decide settled questions under time pressure.
