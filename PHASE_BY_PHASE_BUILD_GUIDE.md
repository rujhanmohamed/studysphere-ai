# StudySphere AI — Phase-by-Phase Build Prompts & Personal Testing Guide

**How to use this document:** For each phase, there are two parts:
1. **Antigravity Prompt** — paste this into Antigravity to have it build that phase.
2. **Your Job** — what *you* do: how to run it, connect the pieces, and verify it actually works, with copy-pasteable terminal commands.

Work through phases strictly in order. Don't start a phase's prompt until the previous phase's checks all pass.

---

## Phase 0 — Project Setup

### Antigravity Prompt

```
Refer to StudySphere AI/DEVELOPMENT_GUIDE.md §2 (Phase 0) and StudySphere AI/SOFTWARE_ARCHITECTURE.md §14 (folder structure).

Build Phase 0 only:
- Scaffold frontend/ (Vite + React + TypeScript + Tailwind CSS + shadcn/ui)
- Scaffold backend/ (FastAPI) with a single GET /health route returning {"status": "ok"}
- Create docker-compose.yml with services: db (postgres:15), backend, frontend
- Create backend/.env.example and frontend/.env.example matching the variables listed in README.md
- Add a GitHub Actions workflow (.github/workflows/ci.yml) that runs lint + a placeholder test job for both frontend and backend
- Add .gitignore covering node_modules, .venv, __pycache__, .env, dist, build

Do not implement any feature beyond this. Show me the final folder tree when done.
```

### Your Job

**1. Install prerequisites (one-time):**
```bash
node --version    # expect v20+
python3 --version # expect 3.11+
docker --version
docker compose version
```

**2. Start everything:**
```bash
cd studysphere-ai
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env.local
docker compose up --build
```

**3. Check backend is alive:**
```bash
curl http://localhost:8000/health
# Expect: {"status":"ok"}
```

**4. Check frontend is alive:**
Open `http://localhost:5173` in a browser — you should see the Vite/React placeholder page.

**5. Check the database is reachable from inside the backend container:**
```bash
docker compose exec backend python -c "import os; print(os.environ.get('DATABASE_URL'))"
docker compose exec db psql -U postgres -c "\l"
# Expect to see your database listed
```

**6. Check CI:**
```bash
git add .
git commit -m "chore: initialize monorepo structure"
git push
```
Then check the **Actions** tab on GitHub — the workflow should run and pass (even with trivial/no tests).

✅ **Phase 0 is done when:** `docker compose up` brings up all three services with no errors, `/health` responds, the frontend loads, and CI is green.

---

## Phase 1 — Authentication

### Antigravity Prompt

```
Refer to StudySphere AI/DEVELOPMENT_GUIDE.md §3 (Phase 1), StudySphere AI/DATABASE_DESIGN.md §4, and StudySphere AI/API_SPECIFICATION.md §2-3.

Build Phase 1 only:
- SQLAlchemy models: User, RefreshToken (exact fields per DATABASE_DESIGN.md §4)
- Alembic migration for these models
- core/security.py: password hashing (bcrypt/argon2), JWT create/decode utilities
- core/deps.py: get_current_user dependency
- services/auth_service.py: register_user, authenticate_user, issue_tokens, refresh_tokens, revoke_refresh_token
- Routes: POST /auth/register, /auth/login, /auth/refresh, /auth/logout, /auth/forgot-password, /auth/reset-password
- Routes: GET /users/me, PATCH /users/me
- Frontend: registration page, login page, AuthContext, Axios interceptor for token attach + refresh, ProtectedRoute component
- Unit tests for password hashing and JWT round-trip
- Integration test: register -> login -> access protected route -> refresh -> logout

Follow the layered architecture: routes call services only, no business logic in route handlers.
Show me the migration file content before applying it.
```

### Your Job

**1. Review the migration before trusting it:**
```bash
docker compose exec backend cat alembic/versions/<generated_file>.py
```
Read it. Confirm it creates `users` and `refresh_tokens` with the right columns/types — especially the `role` enum and unique constraint on `email`.

**2. Apply the migration:**
```bash
docker compose exec backend alembic upgrade head
```

**3. Inspect the actual database schema (don't just trust the migration file — verify it landed):**
```bash
docker compose exec db psql -U postgres -d studysphere -c "\d users"
docker compose exec db psql -U postgres -d studysphere -c "\d refresh_tokens"
```

**4. Run the automated tests:**
```bash
docker compose exec backend pytest -v
```

**5. Manually test the full flow with curl:**
```bash
# Register
curl -X POST http://localhost:8000/api/v1/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"StrongPass123!","full_name":"Test Student"}'

# Login
curl -X POST http://localhost:8000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"StrongPass123!"}'
# Copy the access_token from the response for the next command

# Access protected route (replace <TOKEN>)
curl http://localhost:8000/api/v1/users/me \
  -H "Authorization: Bearer <TOKEN>"
```

**6. Test that bad tokens are correctly rejected:**
```bash
curl http://localhost:8000/api/v1/users/me -H "Authorization: Bearer garbage"
# Expect: 401
```

**7. Frontend check:** Open the browser, register a new account through the UI, log in, confirm you land on a protected page, refresh the browser (token should persist via your storage strategy), then log out and confirm you're redirected.

✅ **Phase 1 is done when:** all curl tests above behave as expected, pytest passes, and the full register→login→view profile→logout flow works in the browser.

---

## Phase 2 — Taxonomy, Study Plans & Tasks

### Antigravity Prompt

```
Refer to StudySphere AI/DEVELOPMENT_GUIDE.md §4 (Phase 2), DATABASE_DESIGN.md §5-6, API_SPECIFICATION.md §4-5, and AI_SYSTEM_DESIGN.md §2 (LLM Gateway).

Build Phase 2 only:
- Models + migrations: Stream, Subject, Topic, StudyPlan, Task
- A seed script (scripts/seed_taxonomy.py) inserting the Biological Science stream with Biology, Chemistry, Physics subjects and a reasonable topic list for each
- Plain CRUD service + routes for study plans and tasks (no AI yet) per API_SPECIFICATION.md §4-5
- ai/llm_gateway.py: provider-agnostic LLM Gateway wrapping LangChain's chat model interface, configured for Google Gemini, with retry/backoff and basic rate limiting
- ai/agents/planner_agent.py: takes subjects/exam_date/daily_study_hours, calls the gateway with structured output, returns a validated task list
- Wire POST /study-plans with generate:true to the Planner Agent
- Frontend: study plan creation UI (manual + "Generate with AI" option), task list/calendar view
- Mock the LLM Gateway in the default test suite; write one separate manual-run test that hits the real Gemini API

Confirm no subject/stream names are hardcoded anywhere in business logic before showing me the result.
```

### Your Job

**1. Set your real Gemini API key (don't use a placeholder for this phase):**
```bash
# Edit backend/.env and set:
# GOOGLE_GEMINI_API_KEY=your_real_key_here
docker compose restart backend
```

**2. Run and check the seed script:**
```bash
docker compose exec backend python scripts/seed_taxonomy.py
docker compose exec db psql -U postgres -d studysphere -c "SELECT name FROM streams;"
docker compose exec db psql -U postgres -d studysphere -c "SELECT s.name, sub.name FROM streams s JOIN subjects sub ON sub.stream_id = s.id;"
```

**3. Confirm no hardcoded subject names (do this yourself, it's a 30-second grep):**
```bash
grep -rn "Biology\|Chemistry\|Physics" backend/app/services backend/app/api backend/app/ai
```
This should return **nothing** except inside the seed script itself. If you see "Biology" referenced in a service or route file, flag it to Antigravity to fix before continuing.

**4. Test manual task/plan CRUD:**
```bash
curl -X POST http://localhost:8000/api/v1/tasks \
  -H "Authorization: Bearer <TOKEN>" -H "Content-Type: application/json" \
  -d '{"title":"Revise Mendelian Genetics","due_date":"2026-07-01"}'

curl http://localhost:8000/api/v1/tasks -H "Authorization: Bearer <TOKEN>"
```

**5. Test AI plan generation — this is the first real AI call, watch it closely:**
```bash
curl -X POST http://localhost:8000/api/v1/study-plans \
  -H "Authorization: Bearer <TOKEN>" -H "Content-Type: application/json" \
  -d '{"generate":true,"subject_ids":["<id1>","<id2>"],"exam_date":"2026-12-15","daily_study_hours":4}'
```
Watch the backend logs in another terminal while this runs:
```bash
docker compose logs -f backend
```
Confirm you see a real call going out to Gemini (not an error), and check the response includes `tasks_created` > 0.

**6. Verify the generated tasks actually landed in the DB:**
```bash
docker compose exec db psql -U postgres -d studysphere -c "SELECT title, due_date FROM tasks ORDER BY created_at DESC LIMIT 10;"
```

**7. Run the test suite (LLM calls should be mocked here, so this should be fast):**
```bash
docker compose exec backend pytest -v -k "not real_llm"
```

✅ **Phase 2 is done when:** taxonomy is seeded and verified in the DB, the hardcoding grep check is clean, manual task CRUD works via curl, and an AI-generated plan produces real persisted tasks.

---

## Phase 3 — Document Upload & Ingestion

### Antigravity Prompt

```
Refer to StudySphere AI/DEVELOPMENT_GUIDE.md §5 (Phase 3), DATABASE_DESIGN.md §7, API_SPECIFICATION.md §6, and AI_SYSTEM_DESIGN.md §4-6.

Build Phase 3 only:
- Models + migration: Document, DocumentChunk
- StorageClient wrapper for an S3-compatible bucket (use environment variables for credentials/bucket name; for local dev, support MinIO or a local-filesystem fallback so I don't need real cloud credentials yet)
- POST /documents: validate file type/size, upload to storage, create document row (status=processing), enqueue background ingestion via FastAPI BackgroundTasks, return 202 immediately
- Ingestion pipeline: text extraction (PDF via pypdf/pdfplumber, DOCX via python-docx, PPTX via python-pptx, OCR fallback for images via pytesseract), chunking (RecursiveCharacterTextSplitter, ~600 tokens, ~75 overlap), embedding (HuggingFace sentence-transformers via an EmbeddingProvider interface), storage into document_chunks + ChromaDB via a VectorStoreRepository interface
- Update document status to ready or failed on completion
- GET/PATCH/DELETE /documents endpoints, with vector cleanup on delete
- Frontend: upload UI showing live processing status (poll GET /documents/{id} every few seconds while status=processing)

Show me how EmbeddingProvider and VectorStoreRepository are structured as interfaces before implementing the concrete ChromaDB version.
```

### Your Job

**1. If using local MinIO for dev storage, add it to docker-compose and start it:**
```bash
docker compose up -d minio   # if Antigravity added this service
```

**2. Upload a real test PDF via curl:**
```bash
curl -X POST http://localhost:8000/api/v1/documents \
  -H "Authorization: Bearer <TOKEN>" \
  -F "file=@/path/to/a/real/test-notes.pdf"
# Note the returned "id"
```

**3. Watch the ingestion happen in real time:**
```bash
docker compose logs -f backend
```
You should see extraction → chunking → embedding log lines (or add them yourself if missing — ask Antigravity to add progress logging if you can't see what's happening).

**4. Poll until status flips to ready:**
```bash
watch -n 2 'curl -s http://localhost:8000/api/v1/documents/<document_id> -H "Authorization: Bearer <TOKEN>"'
```

**5. Verify chunks actually landed in Postgres:**
```bash
docker compose exec db psql -U postgres -d studysphere -c \
  "SELECT chunk_index, left(content, 60) FROM document_chunks WHERE document_id='<document_id>' ORDER BY chunk_index LIMIT 5;"
```
Read the actual chunk text — confirm it's real, readable content, not garbled extraction output.

**6. Verify vectors are queryable (write a tiny throwaway script, or ask Antigravity for a debug script):**
```bash
docker compose exec backend python -c "
from app.ai.rag.vector_store_repository import VectorStoreRepository
repo = VectorStoreRepository()
results = repo.search(query='cell membrane', user_id='<your_user_id>', top_k=3)
for r in results:
    print(r['score'], r['content'][:80])
"
```
If this errors or returns nothing, **stop here and fix it** — nothing in Phase 4 will work until this returns sensible chunks.

**7. Test the failure path on purpose:**
```bash
echo "not a real pdf" > /tmp/fake.pdf
curl -X POST http://localhost:8000/api/v1/documents \
  -H "Authorization: Bearer <TOKEN>" -F "file=@/tmp/fake.pdf"
```
Poll its status — it should end as `failed`, not crash the worker or silently sit at `processing` forever.

**8. Test deletion cleans up vectors:**
```bash
curl -X DELETE http://localhost:8000/api/v1/documents/<document_id> -H "Authorization: Bearer <TOKEN>"
```
Re-run the vector search script from step 6 — that document's chunks should no longer appear.

✅ **Phase 3 is done when:** a real PDF uploads, processes to `ready`, its chunk text reads correctly in Postgres, a direct vector search returns relevant results, the failure path produces `failed` cleanly, and deletion removes vectors.

---

## Phase 4 — RAG & Conversational AI

### Antigravity Prompt

```
Refer to StudySphere AI/DEVELOPMENT_GUIDE.md §6 (Phase 4) very carefully — it specifies a bottom-up build order. Also refer to AI_SYSTEM_DESIGN.md §3-4, 7, 9-13, and API_SPECIFICATION.md §7.

Build Phase 4 in this exact order, pausing to show me each piece before moving to the next:
1. GraphState TypedDict
2. RAG Agent as an isolated function (question + pre-fetched chunks -> answer), testable without the graph
3. The confidence-threshold branch as explicit code (not a prompt instruction) - show me the exact threshold logic
4. Tutor Agent (simple prompt + gateway call, no retrieval)
5. Supervisor node + LangGraph wiring with conditional edges
6. POST /chats, GET /chats, GET /chats/{id}/messages, POST /chats/{id}/messages (non-streamed first)
7. Add SSE streaming to the messages endpoint
8. Frontend chat UI with streaming, and a visually distinct state for "insufficient information" responses

Also create a small golden-set test file with 10-15 question/expected-answer-quality pairs against a real test document, and a test that explicitly verifies an out-of-document question triggers the fallback path, not a hallucinated answer.

Pause after step 3 and show me the threshold logic before continuing - I want to verify this myself.
```

### Your Job

**1. When Antigravity pauses after step 3, manually sanity-check the threshold:**
Ask it to print confidence scores for a few real questions against your Phase 3 test document — one clearly answerable, one clearly not. Confirm the numbers make sense before letting it continue.

**2. Test the chat flow with curl (non-streamed first):**
```bash
# Start a chat scoped to your uploaded document
curl -X POST http://localhost:8000/api/v1/chats \
  -H "Authorization: Bearer <TOKEN>" -H "Content-Type: application/json" \
  -d '{"document_id":"<document_id>"}'
# Note the returned chat id

curl -X POST http://localhost:8000/api/v1/chats/<chat_id>/messages \
  -H "Authorization: Bearer <TOKEN>" -H "Content-Type: application/json" \
  -d '{"content":"What does this document say about the cell membrane?"}'
```
Check the response includes `agent_used`, `retrieval_confidence`, and `sources`.

**3. Deliberately test the fallback — this is the most important test in the whole project:**
```bash
curl -X POST http://localhost:8000/api/v1/chats/<chat_id>/messages \
  -H "Authorization: Bearer <TOKEN>" -H "Content-Type: application/json" \
  -d '{"content":"What is the capital of France?"}'
```
This is unrelated to your study notes — confirm the response is the "insufficient information" message, **not** a confidently wrong/unrelated answer pretending to be grounded.

**4. Test streaming:**
```bash
curl -N http://localhost:8000/api/v1/chats/<chat_id>/messages \
  -H "Authorization: Bearer <TOKEN>" -H "Accept: text/event-stream" \
  -H "Content-Type: application/json" \
  -d '{"content":"Summarize the key point of this document."}'
```
You should see tokens arrive incrementally in the terminal (`-N` disables curl's output buffering so you can see this).

**5. Run the golden-set tests:**
```bash
docker compose exec backend pytest -v -k "golden_set"
```
Read the actual pass/fail output, not just the summary count — if any fail, read the generated answer to judge whether it's a real quality regression or just a strict test assertion.

**6. Cross-user privacy check (do this manually, it matters):**
Create a second test user, upload a different document under that account, and confirm asking Account A's chat about Account B's content correctly returns "insufficient information" (proves vector search isolation works).

**7. Frontend manual check:** Open the chat UI, ask a real question, watch it stream in, then ask an unrelated question and confirm the UI visually flags the "not found in your notes" state differently from a normal answer.

✅ **Phase 4 is done when:** grounded questions get sourced answers, out-of-scope questions reliably trigger the fallback (test this multiple times with different phrasings, not just once), streaming works, and cross-user isolation is verified.

---

## Phase 5 — Quiz Generation

### Antigravity Prompt

```
Refer to StudySphere AI/DEVELOPMENT_GUIDE.md §7 (Phase 5), DATABASE_DESIGN.md §9, API_SPECIFICATION.md §8, and AI_SYSTEM_DESIGN.md (Quiz Agent row in §10).

Build Phase 5 only:
- Models + migration: Quiz, QuizQuestion, QuizAttempt, QuizAnswer
- A Pydantic schema for generated quiz output (questions, options, correct_answer, explanation)
- Quiz Agent: prompts the LLM for structured JSON matching the schema, validates with an output parser, retries once with the validation error appended on failure, fails with 422 on a second failure
- POST /quizzes (generate from document_id or topic_id), GET /quizzes/{id}
- POST /quizzes/{id}/attempts: grading logic for MCQ (exact match) and short_answer (case-insensitive, whitespace-trimmed match), persists attempt + answers, returns score + per-question explanations
- GET /quizzes/{id}/attempts
- Frontend: quiz-taking UI with scored feedback
- Unit tests: malformed JSON correctly rejected, grading logic correctness including edge cases (trailing whitespace, case differences)
- Integration test: generate -> attempt -> grade end to end

Show me 2-3 sample generated quizzes (raw JSON) from your test run before wiring up the frontend, so I can manually review answer-key quality.
```

### Your Job

**1. Read the sample quizzes Antigravity shows you.** Actually check 2-3 questions yourself against the source document — is the `correct_answer` actually correct? This is the one place "looks plausible" isn't good enough; verify by hand.

**2. Generate a real quiz via curl:**
```bash
curl -X POST http://localhost:8000/api/v1/quizzes \
  -H "Authorization: Bearer <TOKEN>" -H "Content-Type: application/json" \
  -d '{"document_id":"<document_id>","question_count":10,"question_types":["mcq","short_answer"]}'
```

**3. Confirm answers are NOT exposed before attempting:**
```bash
curl http://localhost:8000/api/v1/quizzes/<quiz_id> -H "Authorization: Bearer <TOKEN>"
```
Check the response does **not** include `correct_answer` fields — this is a real bug to catch now (answer leakage), not later.

**4. Submit an attempt and check grading:**
```bash
curl -X POST http://localhost:8000/api/v1/quizzes/<quiz_id>/attempts \
  -H "Authorization: Bearer <TOKEN>" -H "Content-Type: application/json" \
  -d '{"answers":[{"question_id":"<qq1>","submitted_answer":"B"},{"question_id":"<qq2>","submitted_answer":"osmosis "}]}'
```
Confirm the trailing-whitespace short answer above still grades correctly if "osmosis" was the right answer (tests your normalization logic).

**5. Run tests:**
```bash
docker compose exec backend pytest -v -k "quiz"
```

**6. Test the malformed-output retry path deliberately** (ask Antigravity to add a temporary debug flag or test that forces the first LLM response to be invalid JSON, to confirm the retry-then-422 path actually works, not just in theory).

✅ **Phase 5 is done when:** generated quizzes hide answers pre-attempt, your manual answer-key spot-check passes, grading handles whitespace/case correctly, and the malformed-output retry path is proven to work.

---

## Phase 6 — Progress & Recommendations

### Antigravity Prompt

```
Refer to StudySphere AI/DEVELOPMENT_GUIDE.md §8 (Phase 6) and DATABASE_DESIGN.md §10.

Before writing any code: propose a concrete weak-area scoring formula in plain language and pseudocode, and show it to me for approval before implementing it.

Once approved, build:
- WeakArea, ProgressSnapshot models + migration
- The scoring formula as a pure Python function (no DB or LLM calls inside it), in a clearly commented module
- A nightly aggregation job (simple scheduled script for now) populating progress_snapshots and weak_areas for all active users
- Recommendation Agent: takes weak areas + exam_date, produces a ranked revision priority list via the LLM gateway
- GET /progress/dashboard, GET /progress/weak-areas, GET /recommendations/revision-priority, GET /recommendations/study-method
- Frontend: dashboard UI showing stats, weak areas, and recommendations
- Unit tests for the scoring function against hand-computed expected values for at least 3 synthetic scenarios
```

### Your Job

**1. Actually review the proposed formula before approving it.** Re-read `DEVELOPMENT_GUIDE.md` §8's example formula for a sanity baseline, and make sure you understand and agree with what Antigravity proposes — this is the one piece of business logic in the whole project you should personally own, not just rubber-stamp.

**2. Hand-verify the unit tests yourself, don't just trust "tests passed":**
```bash
docker compose exec backend pytest -v -k "scoring"
```
Open the test file and manually recompute at least one scenario's expected score with a calculator — confirm the test's expected value is actually correct, not just internally consistent with the code.

**3. Seed some quiz attempt history, then run the job manually:**
```bash
docker compose exec backend python -m app.jobs.compute_progress_snapshots
```

**4. Check the results directly in the database:**
```bash
docker compose exec db psql -U postgres -d studysphere -c \
  "SELECT t.name, wa.score, wa.computed_at FROM weak_areas wa JOIN topics t ON t.id = wa.topic_id WHERE wa.user_id='<your_user_id>' ORDER BY wa.computed_at DESC;"
```

**5. Cross-check the dashboard endpoint matches what you just saw in the DB:**
```bash
curl http://localhost:8000/api/v1/progress/weak-areas -H "Authorization: Bearer <TOKEN>"
curl http://localhost:8000/api/v1/progress/dashboard -H "Authorization: Bearer <TOKEN>"
```

✅ **Phase 6 is done when:** you personally understand and agree with the scoring formula, at least one test's expected value is hand-verified, and dashboard numbers match what's actually in the database.

---

## Phase 7 — Study Rooms

### Antigravity Prompt

```
Refer to StudySphere AI/DEVELOPMENT_GUIDE.md §9 (Phase 7) and API_SPECIFICATION.md §9.

Build Phase 7 only:
- StudyRoom, RoomMembership, RoomMessage models + migration
- Room creation with generated invite_code, join-by-code endpoint
- A reusable membership-check dependency applied to every room-scoped route (read AND write)
- POST/GET /study-rooms, POST /study-rooms/join, GET/POST /study-rooms/{id}/messages, DELETE /study-rooms/{id}/members/{user_id}
- AI invocation within a room: when invoke_ai is true, pass recent room message history into the existing Supervisor graph
- Frontend: room creation/join UI, polling-based message feed (poll every 3-5 seconds), visible "AI is thinking" state
- A test proving a non-member is denied BOTH reading and posting to a private room
```

### Your Job

**1. Create two test users for this phase specifically** (you'll need this for every test below):
```bash
curl -X POST http://localhost:8000/api/v1/auth/register -H "Content-Type: application/json" \
  -d '{"email":"student-a@example.com","password":"StrongPass123!","full_name":"Student A"}'
curl -X POST http://localhost:8000/api/v1/auth/register -H "Content-Type: application/json" \
  -d '{"email":"student-b@example.com","password":"StrongPass123!","full_name":"Student B"}'
# Log in as each to get two separate tokens
```

**2. Student A creates a room:**
```bash
curl -X POST http://localhost:8000/api/v1/study-rooms \
  -H "Authorization: Bearer <TOKEN_A>" -H "Content-Type: application/json" \
  -d '{"name":"Bio Final Sprint","is_private":true}'
# Note the invite_code
```

**3. Confirm Student B is denied access BEFORE joining (this is the critical test):**
```bash
curl http://localhost:8000/api/v1/study-rooms/<room_id>/messages -H "Authorization: Bearer <TOKEN_B>"
# Expect: 403
```

**4. Student B joins, then retries:**
```bash
curl -X POST http://localhost:8000/api/v1/study-rooms/join \
  -H "Authorization: Bearer <TOKEN_B>" -H "Content-Type: application/json" \
  -d '{"invite_code":"<code>"}'

curl http://localhost:8000/api/v1/study-rooms/<room_id>/messages -H "Authorization: Bearer <TOKEN_B>"
# Expect: 200 now
```

**5. Test AI invocation and confirm both users see it:**
```bash
curl -X POST http://localhost:8000/api/v1/study-rooms/<room_id>/messages \
  -H "Authorization: Bearer <TOKEN_A>" -H "Content-Type: application/json" \
  -d '{"content":"@ai explain osmoregulation simply","invoke_ai":true}'

# As Student B, fetch messages and confirm the AI response is visible
curl http://localhost:8000/api/v1/study-rooms/<room_id>/messages -H "Authorization: Bearer <TOKEN_B>"
```

**6. Run the automated authorization test:**
```bash
docker compose exec backend pytest -v -k "room_auth"
```

✅ **Phase 7 is done when:** the non-member-denied test passes for both reading and posting, join-by-code works, and an AI invocation by one member is visible to all members.

---

## Phase 8 — Hardening

### Antigravity Prompt

```
Refer to StudySphere AI/DEVELOPMENT_GUIDE.md §10 (Phase 8) and the Security Hardening section of StudySphere AI/TASK_CHECKLIST.md.

Go through every endpoint listed in API_SPECIFICATION.md and:
1. Confirm ownership/membership enforcement is present (list any endpoint where it's missing or weak)
2. Add rate limiting (Redis-backed) to all /auth/* routes and all AI-invoking routes
3. Harden file upload validation to inspect actual file content/MIME type, not just the extension
4. Add loading and error states to any frontend view missing them
5. Confirm secrets are read from environment variables everywhere, with no hardcoded fallbacks left over from development

Give me a written list of every issue you found and fixed, organized by file, before I do my own pass.
```

### Your Job

**1. Read Antigravity's issue list line by line** — this is the point of the phase; don't skim it.

**2. Test rate limiting actually works:**
```bash
for i in {1..20}; do curl -s -o /dev/null -w "%{http_code}\n" -X POST http://localhost:8000/api/v1/auth/login \
  -H "Content-Type: application/json" -d '{"email":"wrong@example.com","password":"wrong"}'; done
```
You should see `401`s at first, then `429`s once the rate limit kicks in.

**3. Test file upload hardening:**
```bash
# Rename a text file to .pdf and try uploading it
echo "not a pdf" > /tmp/fake.pdf
curl -X POST http://localhost:8000/api/v1/documents \
  -H "Authorization: Bearer <TOKEN>" -F "file=@/tmp/fake.pdf"
```
This should be rejected at upload time (content sniffing) or fail cleanly in ingestion — confirm it's not silently accepted as a valid PDF.

**4. Grep for leftover hardcoded secrets/fallbacks:**
```bash
grep -rn "localhost:5432\|password=\|api_key=" backend/app --include="*.py" | grep -v ".env"
```
Investigate anything that looks like a hardcoded credential rather than an environment variable read.

**5. Run the full existing test suite as a regression check:**
```bash
docker compose exec backend pytest -v
```

**6. Walk the full critical path yourself, manually, as if you were a new student** — register, plan, upload, ask a question, take a quiz, check the dashboard. Note anything that feels broken or confusing.

✅ **Phase 8 is done when:** rate limiting is proven with the loop test above, fake file uploads are rejected, no hardcoded secrets remain, and you've personally walked the full critical path without errors.

---

## Phase 9 — Deployment

### Antigravity Prompt

```
Refer to StudySphere AI/DEVELOPMENT_GUIDE.md §11 (Phase 9) and StudySphere AI/SOFTWARE_ARCHITECTURE.md §12.

Build Phase 9:
- Production-ready multi-stage Dockerfiles for frontend and backend
- A GitHub Actions deploy workflow: on merge to main, build -> run full test suite -> only deploy on success
- A checklist (as a markdown file, DEPLOYMENT_CHECKLIST.md) of every environment variable from .env.example that must be set in production, for me to fill in manually on the hosting platform
- A short PRODUCTION_RUNBOOK.md: common failure modes and first debugging steps

Do not include real secrets anywhere in the repository.
```

### Your Job

**1. Provision accounts yourself (Antigravity can't do this part):** Vercel, Railway (or equivalent), a managed PostgreSQL instance, Qdrant Cloud, an S3-compatible bucket.

**2. Go through `DEPLOYMENT_CHECKLIST.md` line by line**, setting each variable in the hosting platform's secrets UI — don't skip any.

**3. Switch the vector store provider config and confirm Qdrant works before relying on it:**
```bash
# In production env vars:
# VECTOR_DB_PROVIDER=qdrant
# QDRANT_URL=...
# QDRANT_API_KEY=...
```

**4. After deploying, smoke test production directly (not localhost):**
```bash
curl https://api.yourdomain.com/health

curl -X POST https://api.yourdomain.com/api/v1/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"smoketest@example.com","password":"StrongPass123!","full_name":"Smoke Test"}'
```

**5. Verify HTTPS is actually enforced:**
```bash
curl -I http://api.yourdomain.com/health
# Expect a redirect to https, or a refused connection on plain http
```

**6. Verify backups are restorable — don't skip this:**
Follow your hosting provider's restore process into a scratch/throwaway database, and confirm the restored data is queryable. This is the one item people skip and regret during a real incident.

**7. Run your full critical-path walkthrough (Phase 8, step 6) again, this time against the production URL.**

✅ **Phase 9 is done when:** the production URL responds correctly, HTTPS is enforced, a backup has been successfully restored at least once as a test, and the full critical path works end-to-end in production.

---

## Quick Reference — Commands You'll Reuse Constantly

```bash
# Bring everything up / down
docker compose up --build
docker compose down

# Tail backend logs while testing AI features
docker compose logs -f backend

# Open a shell inside the backend container
docker compose exec backend bash

# Open a psql shell into the database
docker compose exec db psql -U postgres -d studysphere

# Run the backend test suite
docker compose exec backend pytest -v

# Run a specific test file or keyword
docker compose exec backend pytest -v -k "auth"

# Apply a new migration
docker compose exec backend alembic upgrade head

# Generate a new migration after changing a model
docker compose exec backend alembic revision --autogenerate -m "describe the change"
```

---

## A Habit Worth Keeping for Every Phase

Before telling Antigravity to move to the next phase, run through this 3-question check yourself:

1. **Did I actually run the curl/psql commands above, or just read Antigravity's summary?** Reading a summary is not verification.
2. **Did anything in the logs look like a warning or quiet failure that "worked anyway"?** These come back to bite you in a later phase, usually the one that depends on this data being correct (e.g., bad chunking surfaces in Phase 4, not Phase 3).
3. **Could I explain, in one sentence, how this phase's pieces connect to the previous phase's pieces?** If not, ask Antigravity to walk you through the connection before moving on — this is exactly the kind of gap `DEVELOPMENT_GUIDE.md` is meant to prevent.
