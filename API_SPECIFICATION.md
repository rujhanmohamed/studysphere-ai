# API Specification

## StudySphere AI — REST API v1

**Base URL:** `https://api.studysphere.ai/api/v1` (production) / `http://localhost:8000/api/v1` (local)
**Format:** JSON over HTTPS
**Auth:** Bearer JWT (`Authorization: Bearer <access_token>`) unless marked Public
**Companion documents:** [`SRS.md`](./SRS.md), [`DATABASE_DESIGN.md`](./DATABASE_DESIGN.md), [`SOFTWARE_ARCHITECTURE.md`](./SOFTWARE_ARCHITECTURE.md)

---

## Table of Contents

1. [Conventions](#1-conventions)
2. [Authentication](#2-authentication)
3. [Users](#3-users)
4. [Study Plans](#4-study-plans)
5. [Tasks](#5-tasks)
6. [Documents (Uploads)](#6-documents-uploads)
7. [RAG / Chats](#7-rag--chats)
8. [Quizzes](#8-quizzes)
9. [Study Rooms](#9-study-rooms)
10. [Progress](#10-progress)
11. [Recommendations](#11-recommendations)
12. [Admin](#12-admin)
13. [Global Error Format](#13-global-error-format)

---

## 1. Conventions

| Convention | Detail |
|---|---|
| Versioning | All routes prefixed `/api/v1/` |
| Pagination | `?page=1&page_size=20` query params; response includes `meta: { page, page_size, total }` |
| Resource IDs | UUID strings |
| Timestamps | ISO 8601 UTC, e.g. `2026-06-26T10:30:00Z` |
| Idempotency | Mutating POSTs that may be retried accept an optional `Idempotency-Key` header |
| Streaming | AI generation endpoints support `Accept: text/event-stream` for incremental token streaming; otherwise return the full response synchronously |
| Rate limiting | Returns `429 Too Many Requests` with a `Retry-After` header when exceeded (AI-008, SEC-008) |

---

## 2. Authentication

### `POST /auth/register`

**Description:** Register a new student. *(FR-001, FR-002)*
**Auth:** Public

**Request:**
```json
{
  "email": "student@example.com",
  "password": "StrongPass123!",
  "full_name": "Nimal Perera",
  "stream_id": "8f1c5b3a-...-...."
}
```

**Response `201`:**
```json
{
  "id": "b2f9...",
  "email": "student@example.com",
  "full_name": "Nimal Perera",
  "role": "student",
  "created_at": "2026-06-26T10:30:00Z"
}
```

**Status Codes:** `201` Created · `400` Validation error · `409` Email already registered

---

### `POST /auth/login`

**Description:** Authenticate and receive tokens. *(FR-003)*
**Auth:** Public

**Request:**
```json
{ "email": "student@example.com", "password": "StrongPass123!" }
```

**Response `200`:**
```json
{
  "access_token": "eyJhbGciOi...",
  "refresh_token": "eyJhbGciOi...",
  "token_type": "bearer",
  "expires_in": 1800
}
```

**Status Codes:** `200` OK · `401` Invalid credentials · `403` Account deactivated

---

### `POST /auth/refresh`

**Description:** Exchange a refresh token for a new access/refresh token pair (rotation). *(SEC-002)*
**Auth:** Public (requires valid refresh token in body)

**Request:** `{ "refresh_token": "eyJhbGciOi..." }`
**Response `200`:** Same shape as `/auth/login` response.
**Status Codes:** `200` OK · `401` Invalid/expired/revoked token

---

### `POST /auth/logout`

**Description:** Revoke the current refresh token. *(FR-004)*
**Auth:** Required

**Request:** `{ "refresh_token": "eyJhbGciOi..." }`
**Response `204`:** No content
**Status Codes:** `204` No Content · `401` Unauthorized

---

### `POST /auth/forgot-password`

**Description:** Trigger password reset email. *(FR-005)*
**Auth:** Public
**Request:** `{ "email": "student@example.com" }`
**Response `202`:** `{ "message": "If an account exists, a reset link has been sent." }`
**Status Codes:** `202` Accepted (always, to avoid email enumeration)

---

### `POST /auth/reset-password`

**Description:** Complete password reset using emailed token. *(FR-005)*
**Auth:** Public
**Request:** `{ "token": "...", "new_password": "NewStrongPass456!" }`
**Response `200`:** `{ "message": "Password updated successfully." }`
**Status Codes:** `200` OK · `400` Invalid/expired token

---

## 3. Users

### `GET /users/me`

**Description:** Get the authenticated user's profile.
**Auth:** Required

**Response `200`:**
```json
{
  "id": "b2f9...",
  "email": "student@example.com",
  "full_name": "Nimal Perera",
  "role": "student",
  "stream": { "id": "8f1c...", "name": "Biological Science" },
  "avatar_url": null
}
```
**Status Codes:** `200` OK · `401` Unauthorized

---

### `PATCH /users/me`

**Description:** Update profile fields. *(FR-006)*
**Auth:** Required

**Request:** `{ "full_name": "Nimal S. Perera", "avatar_url": "https://..." }`
**Response `200`:** Updated user object.
**Status Codes:** `200` OK · `400` Validation error · `401` Unauthorized

---

## 4. Study Plans

### `GET /study-plans`

**Description:** List the student's study plans. *(FR-011)*
**Auth:** Required
**Response `200`:** `{ "data": [ { "id": "...", "title": "A/L Final Sprint", "status": "active", ... } ], "meta": { "page": 1, "total": 2 } }`
**Status Codes:** `200` OK · `401` Unauthorized

---

### `POST /study-plans`

**Description:** Create a study plan manually, or request AI generation via `generate: true`. *(FR-010, FR-011)*
**Auth:** Required

**Request (AI-generated):**
```json
{
  "generate": true,
  "subject_ids": ["...", "...", "..."],
  "exam_date": "2026-12-15",
  "daily_study_hours": 4
}
```

**Response `201`:**
```json
{
  "id": "f3a1...",
  "title": "AI-Generated Plan: Bio Stream Final Term",
  "exam_date": "2026-12-15",
  "generated_by_ai": true,
  "tasks_created": 42,
  "status": "active"
}
```

**Status Codes:** `201` Created · `400` Validation error · `422` AI generation failed (with fallback message) · `401` Unauthorized

---

### `GET /study-plans/{plan_id}`

**Description:** Get a single study plan with its tasks.
**Auth:** Required (owner only)
**Status Codes:** `200` OK · `403` Forbidden (not owner) · `404` Not found

---

### `PATCH /study-plans/{plan_id}`

**Description:** Edit plan metadata (title, exam date, status). *(FR-011)*
**Auth:** Required (owner only)
**Status Codes:** `200` OK · `400` Validation error · `403` Forbidden · `404` Not found

---

### `DELETE /study-plans/{plan_id}`

**Description:** Delete a study plan. *(FR-011)*
**Auth:** Required (owner only)
**Status Codes:** `204` No Content · `403` Forbidden · `404` Not found

---

### `POST /study-plans/{plan_id}/regenerate`

**Description:** Ask the Planner Agent to adjust the plan based on current progress. *(FR-014)*
**Auth:** Required (owner only)
**Response `200`:** Updated plan + summary of changes made.
**Status Codes:** `200` OK · `403` Forbidden · `404` Not found · `422` AI adjustment failed

---

## 5. Tasks

### `GET /tasks`

**Description:** List tasks, filterable by date range/status. *(FR-012, FR-013)*
**Auth:** Required
**Query params:** `status`, `from`, `to`, `study_plan_id`
**Status Codes:** `200` OK · `401` Unauthorized

---

### `POST /tasks`

**Description:** Create a task manually. *(FR-012)*
**Auth:** Required

**Request:**
```json
{ "title": "Revise Mendelian Genetics", "topic_id": "...", "due_date": "2026-07-01" }
```
**Status Codes:** `201` Created · `400` Validation error · `401` Unauthorized

---

### `PATCH /tasks/{task_id}`

**Description:** Update task (status, due date, etc.). *(FR-012)*
**Auth:** Required (owner only)
**Status Codes:** `200` OK · `403` Forbidden · `404` Not found

---

### `DELETE /tasks/{task_id}`

**Auth:** Required (owner only)
**Status Codes:** `204` No Content · `403` Forbidden · `404` Not found

---

## 6. Documents (Uploads)

### `POST /documents`

**Description:** Upload a document (PDF/PPTX/DOCX/image). Returns immediately; processing is async. *(FR-020–025, PERF-003)*
**Auth:** Required
**Content-Type:** `multipart/form-data`

**Request (form fields):** `file`, `subject_id` (optional), `topic_id` (optional)

**Response `202`:**
```json
{
  "id": "d4e2...",
  "file_name": "cell-biology-notes.pdf",
  "file_type": "pdf",
  "status": "processing",
  "created_at": "2026-06-26T10:30:00Z"
}
```

**Status Codes:** `202` Accepted · `400` Invalid file type/missing file · `413` File too large (NFR-008) · `401` Unauthorized

---

### `GET /documents`

**Description:** List the student's documents. *(FR-024)*
**Auth:** Required
**Query params:** `subject_id`, `status`, `page`, `page_size`
**Status Codes:** `200` OK · `401` Unauthorized

---

### `GET /documents/{document_id}`

**Description:** Get document metadata and processing status.
**Auth:** Required (owner only)
**Status Codes:** `200` OK · `403` Forbidden · `404` Not found

---

### `PATCH /documents/{document_id}`

**Description:** Rename or re-tag a document. *(FR-024)*
**Auth:** Required (owner only)
**Status Codes:** `200` OK · `403` Forbidden · `404` Not found

---

### `DELETE /documents/{document_id}`

**Description:** Soft-delete a document (and schedule vector cleanup). *(FR-024, NFR-010)*
**Auth:** Required (owner only)
**Status Codes:** `204` No Content · `403` Forbidden · `404` Not found

---

### `POST /documents/{document_id}/summary`

**Description:** Generate a summary of the document. *(FR-040)*
**Auth:** Required (owner only)
**Response `200`:** `{ "summary": "..." }` (streamable)
**Status Codes:** `200` OK · `403` Forbidden · `404` Not found · `409` Document not yet processed · `422` AI generation failed

---

## 7. RAG / Chats

### `POST /chats`

**Description:** Start a new chat session, optionally scoped to a document. *(FR-030, FR-042)*
**Auth:** Required

**Request:** `{ "document_id": "d4e2..." }` (omit for general tutoring mode)
**Response `201`:** `{ "id": "c1a8...", "document_id": "d4e2...", "created_at": "..." }`
**Status Codes:** `201` Created · `403` Forbidden (document not owned) · `404` Document not found

---

### `GET /chats`

**Description:** List the student's chat sessions.
**Auth:** Required
**Status Codes:** `200` OK · `401` Unauthorized

---

### `GET /chats/{chat_id}/messages`

**Description:** Get message history for a chat session. *(FR-033)*
**Auth:** Required (owner only)
**Status Codes:** `200` OK · `403` Forbidden · `404` Not found

---

### `POST /chats/{chat_id}/messages`

**Description:** Send a question; routed through the Supervisor → Tutor or RAG Agent. *(FR-030–034, FR-041, FR-042, AI-001, AI-005)*
**Auth:** Required (owner only)
**Headers:** `Accept: text/event-stream` for streamed tokens (recommended)

**Request:**
```json
{ "content": "Why does the cell membrane use a phospholipid bilayer?" }
```

**Response `200` (non-streamed):**
```json
{
  "id": "m9a2...",
  "role": "assistant",
  "content": "The phospholipid bilayer forms because of the amphipathic nature of phospholipids...",
  "agent_used": "rag_agent",
  "retrieval_confidence": 0.87,
  "sources": [{ "document_id": "d4e2...", "chunk_index": 12 }]
}
```

**Response `200` (low confidence, AI-005):**
```json
{
  "role": "assistant",
  "content": "I couldn't find this in your uploaded document. Would you like a general explanation instead, or try uploading more material on this topic?",
  "agent_used": "rag_agent",
  "retrieval_confidence": 0.21,
  "sources": []
}
```

**Status Codes:** `200` OK · `403` Forbidden · `404` Chat not found · `422` Generation failed · `429` Rate limited

---

## 8. Quizzes

### `POST /quizzes`

**Description:** Generate a quiz from a document or topic. *(FR-050, AI-006)*
**Auth:** Required

**Request:** `{ "document_id": "d4e2...", "question_count": 10, "question_types": ["mcq", "short_answer"] }`

**Response `201`:**
```json
{
  "id": "q7c3...",
  "title": "Quiz: Cell Biology Notes",
  "question_count": 10,
  "generated_by_ai": true,
  "created_at": "2026-06-26T10:30:00Z"
}
```
**Status Codes:** `201` Created · `400` Validation error · `403` Forbidden · `404` Source not found · `422` Generation failed

---

### `GET /quizzes/{quiz_id}`

**Description:** Get quiz questions (answers excluded for un-attempted quizzes).
**Auth:** Required (owner only)
**Status Codes:** `200` OK · `403` Forbidden · `404` Not found

---

### `POST /quizzes/{quiz_id}/attempts`

**Description:** Submit answers and receive a graded result. *(FR-051, FR-052, FR-053)*
**Auth:** Required (owner only)
**Headers:** `Idempotency-Key` recommended

**Request:**
```json
{
  "answers": [
    { "question_id": "qq1...", "submitted_answer": "B" },
    { "question_id": "qq2...", "submitted_answer": "Osmosis" }
  ]
}
```

**Response `201`:**
```json
{
  "id": "att1...",
  "score": 80.0,
  "results": [
    { "question_id": "qq1...", "is_correct": true },
    { "question_id": "qq2...", "is_correct": false, "explanation": "The correct process is active transport, not osmosis, because..." }
  ]
}
```
**Status Codes:** `201` Created · `400` Validation error (missing answers) · `403` Forbidden · `404` Not found · `409` Already attempted (if single-attempt policy applies)

---

### `GET /quizzes/{quiz_id}/attempts`

**Description:** List attempt history for a quiz. *(FR-052)*
**Auth:** Required (owner only)
**Status Codes:** `200` OK · `403` Forbidden · `404` Not found

---

## 9. Study Rooms

### `POST /study-rooms`

**Description:** Create a study room. *(FR-080)*
**Auth:** Required
**Request:** `{ "name": "Bio Final Term Squad", "subject_id": "...", "is_private": true }`
**Response `201`:** Room object including generated `invite_code`.
**Status Codes:** `201` Created · `400` Validation error

---

### `POST /study-rooms/join`

**Description:** Join a room via invite code. *(FR-080)*
**Auth:** Required
**Request:** `{ "invite_code": "ABCD1234" }`
**Status Codes:** `200` OK · `404` Invalid code · `409` Already a member

---

### `GET /study-rooms/{room_id}/messages`

**Description:** Get room chat history. *(FR-081)*
**Auth:** Required (member only)
**Status Codes:** `200` OK · `403` Forbidden (not a member) · `404` Not found

---

### `POST /study-rooms/{room_id}/messages`

**Description:** Post a message; prefix with `@ai` (or a dedicated field) to invoke the AI assistant with room-shared context. *(FR-081, FR-082)*
**Auth:** Required (member only)

**Request:** `{ "content": "@ai can someone explain osmoregulation simply?", "invoke_ai": true }`
**Status Codes:** `201` Created · `403` Forbidden · `404` Not found · `422` AI generation failed

---

### `DELETE /study-rooms/{room_id}/members/{user_id}`

**Description:** Remove a member (owner only). *(FR-083)*
**Auth:** Required (room owner only)
**Status Codes:** `204` No Content · `403` Forbidden · `404` Not found

---

## 10. Progress

### `GET /progress/dashboard`

**Description:** Summary statistics for the dashboard. *(FR-060, FR-062)*
**Auth:** Required

**Response `200`:**
```json
{
  "total_study_minutes_7d": 840,
  "tasks_completed_7d": 18,
  "avg_quiz_score_30d": 76.4,
  "current_streak_days": 5
}
```
**Status Codes:** `200` OK · `401` Unauthorized

---

### `GET /progress/weak-areas`

**Description:** Current weak topics, ranked. *(FR-061, AI-007)*
**Auth:** Required

**Response `200`:**
```json
{
  "data": [
    { "topic": "Genetics: Mendelian Inheritance", "score": 38.5, "computed_at": "2026-06-25T00:00:00Z" },
    { "topic": "Organic Chemistry: Isomerism", "score": 45.0, "computed_at": "2026-06-25T00:00:00Z" }
  ]
}
```
**Status Codes:** `200` OK · `401` Unauthorized

---

## 11. Recommendations

### `GET /recommendations/revision-priority`

**Description:** Recommended revision order based on weak areas + exam proximity. *(FR-070)*
**Auth:** Required
**Status Codes:** `200` OK · `401` Unauthorized · `422` Recommendation generation failed (falls back to weak-areas ranking)

---

### `GET /recommendations/study-method`

**Description:** Recommended study method/schedule based on behavior patterns. *(FR-071)*
**Auth:** Required
**Status Codes:** `200` OK · `401` Unauthorized

---

## 12. Admin

> All routes below require `role = admin`. *(FR-100–102)*

### `GET /admin/stats`

**Description:** Aggregate platform usage statistics.
**Auth:** Required (admin)
**Status Codes:** `200` OK · `403` Forbidden (non-admin)

---

### `POST /admin/taxonomy/streams` / `subjects` / `topics`

**Description:** Manage taxonomy entries. *(FR-101)*
**Auth:** Required (admin)
**Status Codes:** `201` Created · `400` Validation error · `403` Forbidden

---

### `GET /admin/study-rooms/flagged-messages`

**Description:** List flagged study room messages for moderation. *(FR-102)*
**Auth:** Required (admin)
**Status Codes:** `200` OK · `403` Forbidden

---

### `DELETE /admin/room-messages/{message_id}`

**Description:** Remove a flagged message. *(FR-102)*
**Auth:** Required (admin)
**Status Codes:** `204` No Content · `403` Forbidden · `404` Not found

---

## 13. Global Error Format

All error responses follow a consistent shape:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "email: must be a valid email address",
    "details": { "field": "email" }
  }
}
```

| HTTP Status | Common `code` values |
|---|---|
| 400 | `VALIDATION_ERROR`, `INVALID_FILE_TYPE` |
| 401 | `UNAUTHORIZED`, `TOKEN_EXPIRED` |
| 403 | `FORBIDDEN`, `NOT_OWNER` |
| 404 | `NOT_FOUND` |
| 409 | `CONFLICT`, `DUPLICATE_EMAIL`, `ALREADY_MEMBER` |
| 413 | `FILE_TOO_LARGE` |
| 422 | `AI_GENERATION_FAILED`, `INSUFFICIENT_CONTEXT` |
| 429 | `RATE_LIMITED` |
| 500 | `INTERNAL_ERROR` |

> **Note on `422` for AI failures:** AI generation endpoints distinguish between "your request was invalid" (`400`) and "the request was valid but the AI step failed" (`422`, e.g., LLM timeout, provider error). This distinction matters for frontend UX — a `422` should prompt a "Try again" action, not a form-correction message (ties to AI-010 in `SRS.md`).
