# Database Design Document

## StudySphere AI

**Version:** 1.0
**Database:** PostgreSQL 15+
**Companion documents:** [`SRS.md`](./SRS.md), [`SOFTWARE_ARCHITECTURE.md`](./SOFTWARE_ARCHITECTURE.md)

---

## Table of Contents

1. [Design Goals](#1-design-goals)
2. [ERD Overview](#2-erd-overview)
3. [Naming Conventions](#3-naming-conventions)
4. [Core Tables](#4-core-tables)
5. [Taxonomy Tables (Stream/Subject/Topic)](#5-taxonomy-tables-streamsubjecttopic)
6. [Study Planning Tables](#6-study-planning-tables)
7. [Document & RAG Tables](#7-document--rag-tables)
8. [Chat Tables](#8-chat-tables)
9. [Quiz Tables](#9-quiz-tables)
10. [Progress & Analytics Tables](#10-progress--analytics-tables)
11. [Study Room Tables](#11-study-room-tables)
12. [Relationships Summary](#12-relationships-summary)
13. [Indexes](#13-indexes)
14. [Constraints](#14-constraints)
15. [Future Tables](#15-future-tables)

---

## 1. Design Goals

- **Stream-agnostic taxonomy:** subjects/topics are rows, not enums, so adding Mathematics/Commerce/Arts/Technology (FUT-001) requires zero schema changes.
- **PostgreSQL as the single source of truth** for all structured data. Binary files live in object storage; vector embeddings live in the vector store — both reference back to PostgreSQL by ID, never the reverse.
- **Normalized core, denormalized analytics:** transactional tables (users, tasks, attempts) are normalized; progress/statistics may use materialized views or summary tables for read performance (NFR-006).
- **Soft deletes where data has downstream value** (e.g., documents, quiz attempts) so analytics and audit trails survive a user's "delete" action without permanently destroying history needed for trend analysis — actual hard deletion is a separate, explicit purge process (supports NFR-010 right-to-erasure on request).

---

## 2. ERD Overview

```mermaid
erDiagram
    USERS ||--o{ STUDY_PLANS : creates
    USERS ||--o{ TASKS : owns
    USERS ||--o{ DOCUMENTS : uploads
    USERS ||--o{ CHAT_SESSIONS : starts
    USERS ||--o{ QUIZ_ATTEMPTS : takes
    USERS ||--o{ ROOM_MEMBERSHIPS : joins
    USERS }o--|| STREAMS : belongs_to

    STREAMS ||--o{ SUBJECTS : contains
    SUBJECTS ||--o{ TOPICS : contains

    STUDY_PLANS ||--o{ TASKS : breaks_into
    TASKS }o--o{ TOPICS : targets

    DOCUMENTS ||--o{ DOCUMENT_CHUNKS : split_into
    DOCUMENTS }o--|| SUBJECTS : tagged_with
    DOCUMENTS }o--o| TOPICS : tagged_with

    CHAT_SESSIONS ||--o{ CHAT_MESSAGES : contains
    CHAT_SESSIONS }o--o| DOCUMENTS : about

    QUIZZES ||--o{ QUIZ_QUESTIONS : contains
    QUIZZES }o--o| DOCUMENTS : generated_from
    QUIZZES }o--o| TOPICS : generated_from
    QUIZ_ATTEMPTS ||--o{ QUIZ_ANSWERS : contains
    QUIZ_ATTEMPTS }o--|| QUIZZES : attempts

    STUDY_ROOMS ||--o{ ROOM_MEMBERSHIPS : has
    STUDY_ROOMS ||--o{ ROOM_MESSAGES : contains

    PROGRESS_SNAPSHOTS }o--|| USERS : summarizes
    WEAK_AREAS }o--|| USERS : identifies
    WEAK_AREAS }o--|| TOPICS : flags
```

---

## 3. Naming Conventions

| Rule | Example |
|---|---|
| Tables: plural, snake_case | `study_plans`, `quiz_attempts` |
| Primary keys: `id` (UUID) | `id UUID PRIMARY KEY DEFAULT gen_random_uuid()` |
| Foreign keys: `<singular_referenced_table>_id` | `user_id`, `document_id`, `topic_id` |
| Timestamps: `created_at`, `updated_at` (UTC, `timestamptz`) | on every table |
| Soft delete flag: `deleted_at` (nullable `timestamptz`) | `NULL` = active |
| Boolean columns: `is_<adjective>` | `is_active`, `is_correct` |
| Enum-like columns backed by Postgres `ENUM` types or constrained text + check constraint | `status`, `role` |

> **Why UUID primary keys instead of auto-incrementing integers:** UUIDs avoid leaking record counts/growth rate through the API, are safe to generate client-side or across distributed workers (relevant once ingestion moves to a separate worker pool — see `SOFTWARE_ARCHITECTURE.md` §13), and avoid collisions if data is ever merged across environments.

---

## 4. Core Tables

### `users`

| Column | Type | Constraints |
|---|---|---|
| id | UUID | PK |
| email | TEXT | UNIQUE, NOT NULL |
| password_hash | TEXT | NOT NULL |
| full_name | TEXT | NOT NULL |
| role | ENUM('student','admin','teacher','parent') | NOT NULL, DEFAULT 'student' |
| stream_id | UUID | FK → streams.id, NULLABLE |
| avatar_url | TEXT | NULLABLE |
| is_active | BOOLEAN | NOT NULL, DEFAULT true |
| email_verified_at | TIMESTAMPTZ | NULLABLE |
| created_at | TIMESTAMPTZ | NOT NULL, DEFAULT now() |
| updated_at | TIMESTAMPTZ | NOT NULL, DEFAULT now() |
| deleted_at | TIMESTAMPTZ | NULLABLE |

> `role` includes `teacher`/`parent` now (as inert values) so FUT-003/FUT-004 don't require an enum migration later — only new functionality wired on top.

### `refresh_tokens`

| Column | Type | Constraints |
|---|---|---|
| id | UUID | PK |
| user_id | UUID | FK → users.id, NOT NULL |
| token_hash | TEXT | NOT NULL, UNIQUE |
| expires_at | TIMESTAMPTZ | NOT NULL |
| revoked_at | TIMESTAMPTZ | NULLABLE |
| created_at | TIMESTAMPTZ | NOT NULL, DEFAULT now() |

---

## 5. Taxonomy Tables (Stream/Subject/Topic)

This is the core mechanism enabling multi-stream support without architectural change.

### `streams`

| Column | Type | Constraints |
|---|---|---|
| id | UUID | PK |
| name | TEXT | UNIQUE, NOT NULL (e.g., "Biological Science") |
| slug | TEXT | UNIQUE, NOT NULL (e.g., "bio-science") |
| is_active | BOOLEAN | NOT NULL, DEFAULT true |
| created_at | TIMESTAMPTZ | NOT NULL, DEFAULT now() |

### `subjects`

| Column | Type | Constraints |
|---|---|---|
| id | UUID | PK |
| stream_id | UUID | FK → streams.id, NOT NULL |
| name | TEXT | NOT NULL (e.g., "Biology", "Chemistry", "Physics") |
| slug | TEXT | NOT NULL |
| created_at | TIMESTAMPTZ | NOT NULL, DEFAULT now() |

`UNIQUE (stream_id, slug)`

### `topics`

| Column | Type | Constraints |
|---|---|---|
| id | UUID | PK |
| subject_id | UUID | FK → subjects.id, NOT NULL |
| parent_topic_id | UUID | FK → topics.id, NULLABLE (self-referencing for sub-topics) |
| name | TEXT | NOT NULL |
| slug | TEXT | NOT NULL |
| order_index | INTEGER | NOT NULL, DEFAULT 0 |
| created_at | TIMESTAMPTZ | NOT NULL, DEFAULT now() |

> Self-referencing `parent_topic_id` allows arbitrary topic/sub-topic nesting (e.g., Biology → Genetics → Mendelian Inheritance) without additional tables.

---

## 6. Study Planning Tables

### `study_plans`

| Column | Type | Constraints |
|---|---|---|
| id | UUID | PK |
| user_id | UUID | FK → users.id, NOT NULL |
| title | TEXT | NOT NULL |
| exam_date | DATE | NULLABLE |
| daily_study_hours | NUMERIC(4,2) | NULLABLE |
| generated_by_ai | BOOLEAN | NOT NULL, DEFAULT false |
| status | ENUM('active','completed','archived') | NOT NULL, DEFAULT 'active' |
| created_at | TIMESTAMPTZ | NOT NULL, DEFAULT now() |
| updated_at | TIMESTAMPTZ | NOT NULL, DEFAULT now() |

### `tasks`

| Column | Type | Constraints |
|---|---|---|
| id | UUID | PK |
| user_id | UUID | FK → users.id, NOT NULL |
| study_plan_id | UUID | FK → study_plans.id, NULLABLE |
| topic_id | UUID | FK → topics.id, NULLABLE |
| title | TEXT | NOT NULL |
| description | TEXT | NULLABLE |
| due_date | DATE | NULLABLE |
| status | ENUM('pending','in_progress','completed','skipped') | NOT NULL, DEFAULT 'pending' |
| completed_at | TIMESTAMPTZ | NULLABLE |
| created_at | TIMESTAMPTZ | NOT NULL, DEFAULT now() |
| updated_at | TIMESTAMPTZ | NOT NULL, DEFAULT now() |

---

## 7. Document & RAG Tables

### `documents`

| Column | Type | Constraints |
|---|---|---|
| id | UUID | PK |
| user_id | UUID | FK → users.id, NOT NULL |
| subject_id | UUID | FK → subjects.id, NULLABLE |
| topic_id | UUID | FK → topics.id, NULLABLE |
| file_name | TEXT | NOT NULL |
| file_type | ENUM('pdf','pptx','docx','image') | NOT NULL |
| storage_key | TEXT | NOT NULL (object storage reference) |
| size_bytes | BIGINT | NOT NULL |
| status | ENUM('uploaded','processing','ready','failed') | NOT NULL, DEFAULT 'uploaded' |
| ocr_applied | BOOLEAN | NOT NULL, DEFAULT false |
| created_at | TIMESTAMPTZ | NOT NULL, DEFAULT now() |
| deleted_at | TIMESTAMPTZ | NULLABLE |

### `document_chunks`

| Column | Type | Constraints |
|---|---|---|
| id | UUID | PK |
| document_id | UUID | FK → documents.id, NOT NULL |
| chunk_index | INTEGER | NOT NULL |
| content | TEXT | NOT NULL |
| vector_id | TEXT | NOT NULL (reference into vector store) |
| token_count | INTEGER | NULLABLE |
| created_at | TIMESTAMPTZ | NOT NULL, DEFAULT now() |

`UNIQUE (document_id, chunk_index)`

> This table is the link between PostgreSQL (source of truth) and the vector store (embedding index). If the vector store is rebuilt or migrated (Chroma → Qdrant), `document_chunks` is what re-embedding iterates over — no data loss risk.

---

## 8. Chat Tables

### `chat_sessions`

| Column | Type | Constraints |
|---|---|---|
| id | UUID | PK |
| user_id | UUID | FK → users.id, NOT NULL |
| document_id | UUID | FK → documents.id, NULLABLE (NULL = general tutoring session) |
| title | TEXT | NULLABLE |
| created_at | TIMESTAMPTZ | NOT NULL, DEFAULT now() |
| updated_at | TIMESTAMPTZ | NOT NULL, DEFAULT now() |

### `chat_messages`

| Column | Type | Constraints |
|---|---|---|
| id | UUID | PK |
| chat_session_id | UUID | FK → chat_sessions.id, NOT NULL |
| role | ENUM('user','assistant') | NOT NULL |
| content | TEXT | NOT NULL |
| agent_used | TEXT | NULLABLE (e.g., "rag_agent", "tutor_agent") |
| retrieval_confidence | NUMERIC(4,3) | NULLABLE (populated for RAG responses) |
| created_at | TIMESTAMPTZ | NOT NULL, DEFAULT now() |

---

## 9. Quiz Tables

### `quizzes`

| Column | Type | Constraints |
|---|---|---|
| id | UUID | PK |
| user_id | UUID | FK → users.id, NOT NULL |
| document_id | UUID | FK → documents.id, NULLABLE |
| topic_id | UUID | FK → topics.id, NULLABLE |
| title | TEXT | NOT NULL |
| generated_by_ai | BOOLEAN | NOT NULL, DEFAULT true |
| created_at | TIMESTAMPTZ | NOT NULL, DEFAULT now() |

`CHECK (document_id IS NOT NULL OR topic_id IS NOT NULL)` — a quiz must be generated from at least one source.

### `quiz_questions`

| Column | Type | Constraints |
|---|---|---|
| id | UUID | PK |
| quiz_id | UUID | FK → quizzes.id, NOT NULL |
| question_text | TEXT | NOT NULL |
| question_type | ENUM('mcq','short_answer') | NOT NULL |
| options | JSONB | NULLABLE (for MCQ) |
| correct_answer | TEXT | NOT NULL |
| explanation | TEXT | NULLABLE |
| order_index | INTEGER | NOT NULL |

### `quiz_attempts`

| Column | Type | Constraints |
|---|---|---|
| id | UUID | PK |
| quiz_id | UUID | FK → quizzes.id, NOT NULL |
| user_id | UUID | FK → users.id, NOT NULL |
| score | NUMERIC(5,2) | NULLABLE |
| started_at | TIMESTAMPTZ | NOT NULL, DEFAULT now() |
| completed_at | TIMESTAMPTZ | NULLABLE |

### `quiz_answers`

| Column | Type | Constraints |
|---|---|---|
| id | UUID | PK |
| quiz_attempt_id | UUID | FK → quiz_attempts.id, NOT NULL |
| quiz_question_id | UUID | FK → quiz_questions.id, NOT NULL |
| submitted_answer | TEXT | NOT NULL |
| is_correct | BOOLEAN | NOT NULL |

`UNIQUE (quiz_attempt_id, quiz_question_id)`

---

## 10. Progress & Analytics Tables

### `weak_areas`

| Column | Type | Constraints |
|---|---|---|
| id | UUID | PK |
| user_id | UUID | FK → users.id, NOT NULL |
| topic_id | UUID | FK → topics.id, NOT NULL |
| score | NUMERIC(5,2) | NOT NULL (computed weakness score, see AI-007) |
| computed_at | TIMESTAMPTZ | NOT NULL, DEFAULT now() |

`UNIQUE (user_id, topic_id, computed_at)` — historized, not overwritten, so weakness trends over time are queryable.

### `progress_snapshots`

| Column | Type | Constraints |
|---|---|---|
| id | UUID | PK |
| user_id | UUID | FK → users.id, NOT NULL |
| snapshot_date | DATE | NOT NULL |
| total_study_minutes | INTEGER | NOT NULL, DEFAULT 0 |
| tasks_completed | INTEGER | NOT NULL, DEFAULT 0 |
| quizzes_taken | INTEGER | NOT NULL, DEFAULT 0 |
| avg_quiz_score | NUMERIC(5,2) | NULLABLE |

`UNIQUE (user_id, snapshot_date)` — one row per student per day, aggregated nightly; powers the dashboard (FR-062) without expensive on-the-fly joins across raw tables.

---

## 11. Study Room Tables

### `study_rooms`

| Column | Type | Constraints |
|---|---|---|
| id | UUID | PK |
| owner_id | UUID | FK → users.id, NOT NULL |
| name | TEXT | NOT NULL |
| subject_id | UUID | FK → subjects.id, NULLABLE |
| is_private | BOOLEAN | NOT NULL, DEFAULT true |
| invite_code | TEXT | UNIQUE, NULLABLE |
| created_at | TIMESTAMPTZ | NOT NULL, DEFAULT now() |

### `room_memberships`

| Column | Type | Constraints |
|---|---|---|
| id | UUID | PK |
| study_room_id | UUID | FK → study_rooms.id, NOT NULL |
| user_id | UUID | FK → users.id, NOT NULL |
| role | ENUM('owner','member') | NOT NULL, DEFAULT 'member' |
| joined_at | TIMESTAMPTZ | NOT NULL, DEFAULT now() |

`UNIQUE (study_room_id, user_id)`

### `room_messages`

| Column | Type | Constraints |
|---|---|---|
| id | UUID | PK |
| study_room_id | UUID | FK → study_rooms.id, NOT NULL |
| sender_id | UUID | FK → users.id, NULLABLE (NULL = AI assistant message) |
| content | TEXT | NOT NULL |
| is_ai_message | BOOLEAN | NOT NULL, DEFAULT false |
| flagged | BOOLEAN | NOT NULL, DEFAULT false |
| created_at | TIMESTAMPTZ | NOT NULL, DEFAULT now() |

---

## 12. Relationships Summary

| Parent | Child | Cardinality | On Delete |
|---|---|---|---|
| users | study_plans | 1:N | CASCADE |
| users | tasks | 1:N | CASCADE |
| users | documents | 1:N | CASCADE (soft delete at app layer first) |
| streams | subjects | 1:N | RESTRICT |
| subjects | topics | 1:N | RESTRICT |
| topics | topics (self) | 1:N | RESTRICT |
| study_plans | tasks | 1:N | SET NULL |
| documents | document_chunks | 1:N | CASCADE |
| chat_sessions | chat_messages | 1:N | CASCADE |
| quizzes | quiz_questions | 1:N | CASCADE |
| quizzes | quiz_attempts | 1:N | CASCADE |
| quiz_attempts | quiz_answers | 1:N | CASCADE |
| study_rooms | room_memberships | 1:N | CASCADE |
| study_rooms | room_messages | 1:N | CASCADE |

> **RESTRICT on taxonomy tables:** Streams/subjects/topics must not be deletable while referenced by content — prevents accidental orphaning of a student's documents/tasks. Deactivation uses `is_active = false`, not deletion.

---

## 13. Indexes

| Table | Index | Purpose |
|---|---|---|
| users | UNIQUE(email) | Login lookup, uniqueness |
| refresh_tokens | INDEX(user_id), UNIQUE(token_hash) | Token validation/revocation |
| tasks | INDEX(user_id, due_date) | Dashboard/calendar queries |
| tasks | INDEX(study_plan_id) | Plan detail view |
| documents | INDEX(user_id, status) | "My documents" list, filter by processing state |
| document_chunks | INDEX(document_id) | Re-indexing, chunk retrieval |
| chat_messages | INDEX(chat_session_id, created_at) | Ordered message history |
| quiz_attempts | INDEX(user_id, quiz_id) | Attempt history per student |
| weak_areas | INDEX(user_id, computed_at) | Latest weak-area lookup, trend queries |
| progress_snapshots | INDEX(user_id, snapshot_date) | Dashboard time-series queries |
| room_messages | INDEX(study_room_id, created_at) | Ordered room chat history |
| topics | INDEX(subject_id), INDEX(parent_topic_id) | Taxonomy tree traversal |

---

## 14. Constraints

- All foreign keys are `NOT NULL` unless explicitly marked nullable in the tables above (nullable FKs represent genuinely optional relationships, e.g., a chat session not tied to a document).
- `CHECK` constraints enforce logical invariants beyond type-level guarantees, e.g.:
  - `quizzes`: must reference a document or a topic (Section 9).
  - `quiz_attempts.score`: `CHECK (score IS NULL OR (score >= 0 AND score <= 100))`.
  - `study_plans.daily_study_hours`: `CHECK (daily_study_hours IS NULL OR daily_study_hours > 0)`.
- `ENUM` types are defined as native PostgreSQL enums (not free-text columns) for `role`, `status`, `question_type`, `file_type` — invalid values are rejected at the database level, not just the application level, as defense-in-depth.
- All `timestamptz` columns are stored in UTC; conversion to student-local time happens at the presentation layer only.

---

## 15. Future Tables

> Not created in V1; documented for forward planning (traceable to Section 8 of `SRS.md`).

| Table | Purpose | Related FUT ID |
|---|---|---|
| `teacher_classes` | Map teachers to groups of students | FUT-003 |
| `parent_student_links` | Link parent accounts to student accounts | FUT-004 |
| `subscriptions` | Track payment/subscription tier per user | FUT-007 |
| `notifications` | Persisted notification history (motivational nudges, reminders) | FR-090 (extended) |
| `device_sync_state` | Support offline mode sync conflict resolution | FUT-005 |
