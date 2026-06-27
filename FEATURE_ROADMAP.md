# Feature Roadmap

## StudySphere AI

**Version:** 1.0
**Companion documents:** [`SRS.md`](./SRS.md), [`PROJECT_WORKFLOW.md`](./PROJECT_WORKFLOW.md)

---

## Table of Contents

1. [Versioning Philosophy](#1-versioning-philosophy)
2. [Version 1 (MVP)](#2-version-1-mvp)
3. [Version 1.5](#3-version-15)
4. [Version 2](#4-version-2)
5. [Version 3](#5-version-3)
6. [Future AI Features](#6-future-ai-features)
7. [Future Mobile App](#7-future-mobile-app)
8. [Future Teacher Portal](#8-future-teacher-portal)
9. [Future Parent Portal](#9-future-parent-portal)
10. [Roadmap Visualization](#10-roadmap-visualization)

---

## 1. Versioning Philosophy

Each version is scoped to be **independently shippable and demoable** — V1 is a real, usable product on its own, not a stepping stone with no standalone value. Later versions add depth (better AI quality, more collaboration features) and breadth (more streams, more portals) without requiring rework of earlier versions, because of the architectural decisions documented in `SOFTWARE_ARCHITECTURE.md` (stream-agnostic taxonomy, provider abstractions, modular agent design).

---

## 2. Version 1 (MVP)

**Goal:** A single student can manage their study life and get real value from AI tutoring, for the Biological Science stream, end to end.

| Feature | Source FR(s) |
|---|---|
| Registration, login, profile | FR-001–007 |
| Manual + AI-generated study plans | FR-010, FR-011 |
| Task management (create/edit/complete) | FR-012, FR-013 |
| Document upload (PDF, PPTX, DOCX, image) | FR-020–025 |
| RAG-based Q&A on uploaded documents | FR-030–034 |
| Document summarization | FR-040 |
| General AI tutoring (non-document) | FR-041, FR-042 |
| Quiz generation + attempt + scoring | FR-050–053 |
| Basic progress dashboard | FR-060, FR-062 |
| Weak-area detection | FR-061 |

**Explicitly deferred from V1:** study rooms, recommendations, motivation features, admin tooling beyond the basics — these add real value but aren't required for a student to get the platform's core promise (study smarter with AI help on their own material).

---

## 3. Version 1.5

**Goal:** Add the collaborative and adaptive layer on top of a stable V1 core.

| Feature | Source FR(s) |
|---|---|
| Study rooms (create/join/discuss) | FR-080, FR-081, FR-083 |
| AI assistant inside study rooms | FR-082 |
| Revision priority recommendations | FR-070 |
| Study method recommendations | FR-071 |
| Handwritten notes OCR upload | FR-021 |
| Basic admin dashboard (usage stats, taxonomy management) | FR-100, FR-101 |

**Why this grouping:** Study rooms and recommendations both depend on a stable Progress Analysis layer (V1's weak-area detection) and a stable Supervisor/agent graph (V1's RAG/Tutor agents) — they're genuine additions on a proven foundation, not parallel-track features that could have shipped in V1 without that foundation existing first.

---

## 4. Version 2

**Goal:** Deepen AI quality and engagement; move from "useful" to "delightful and sticky."

| Feature | Description |
|---|---|
| Motivation Agent + streaks/engagement nudges (FR-090, FR-091) | Proactive, behavior-triggered messages, not just reactive Q&A |
| Hybrid search (keyword + vector) for RAG | Improves retrieval precision for exact terminology (enzyme names, formulas) |
| Re-ranking of retrieved chunks | Cross-encoder re-ranking on top of vector similarity for higher-quality context |
| Quiz answer explanations enriched with citations | Link explanations back to the specific source chunk, not just generated text |
| Per-agent automated evaluation harness | Golden-set regression testing on every deploy (see `AI_SYSTEM_DESIGN.md` §15) |
| Spaced-repetition scheduling | Formalize FR-071's "study method" recommendation into an actual spaced-repetition task scheduler |
| Admin moderation tools for study rooms | FR-102 — full flagging/removal workflow, not just visibility |

---

## 5. Version 3

**Goal:** Expand beyond the Biological Science stream — the architectural payoff of V1's design decisions.

| Feature | Description |
|---|---|
| Mathematics stream | New subjects/topics as data; may need stream-aware prompt calibration (step-by-step worked examples) per `AI_SYSTEM_DESIGN.md` §15 |
| Commerce stream | New subjects/topics as data |
| Arts stream | New subjects/topics as data |
| Technology stream | New subjects/topics as data |
| Multi-stream study plans | A student combining subjects across streams (e.g., a student exploring a stream change) |
| Stream-aware quiz formatting | Different question styles suited to each stream's assessment conventions |

**Validation note:** Before building Version 3 features, re-run the "dry run" check from `SRS.md` §9 (Acceptance Criteria item 6) — confirm a new stream can be modeled in data alone. If it can't, that's a signal the architecture drifted during V1/V1.5/V2 development and needs correction before scaling streams further.

---

## 6. Future AI Features

> Exploratory, not committed — revisit after V3 ships and real usage data exists.

- **Voice-based tutoring** — spoken Q&A, useful for students who find typing slower than speaking, or for accessibility.
- **Image-based question answering** — e.g., a student photographs a diagram or a printed question and asks about it directly, beyond the current document-upload flow.
- **Personalized difficulty calibration** — the Tutor/RAG agents adjust explanation depth per student based on historical comprehension signals, not just a fixed "A/L level" calibration for everyone.
- **Cross-subject concept linking** — e.g., connecting a Chemistry topic to a related Biology topic automatically, modeling how A/L subjects genuinely overlap.

---

## 7. Future Mobile App

- Native iOS/Android app (likely React Native, reusing business logic/API contracts from the web app).
- Push notifications for task reminders and motivational nudges (a natural extension of FR-090/091, much more effective on mobile than web).
- Offline mode: cached study plans/tasks with sync-on-reconnect (ties to the `device_sync_state` future table in `DATABASE_DESIGN.md` §15).
- Camera-first document upload (photograph a textbook page directly into the ingestion pipeline).

---

## 8. Future Teacher Portal

- Teacher accounts (role already modeled in `users.role` per `DATABASE_DESIGN.md` §4) linked to classes of students via the future `teacher_classes` table.
- Assign reading material or tasks directly to a class.
- View class-level (anonymized/aggregated) progress and weak-area trends — not individual student surveillance without consent frameworks in place.
- Review and adjust AI-generated quizzes before assigning them to a class.

---

## 9. Future Parent Portal

- Parent accounts linked to a student via the future `parent_student_links` table.
- High-level progress visibility (study time, task completion, overall trend) — deliberately less granular than what the student themselves sees, to respect the student's ownership of their own detailed learning data.
- Optional notification digest (weekly summary) rather than real-time monitoring, to support healthy parental involvement without fostering surveillance dynamics.

---

## 10. Roadmap Visualization

```mermaid
flowchart LR
    V1["V1 (MVP)\nCore study + RAG + quizzes"] --> V15["V1.5\nRooms + Recommendations"]
    V15 --> V2["V2\nAI quality + engagement"]
    V2 --> V3["V3\nMulti-stream expansion"]
    V3 --> FutureAI["Future AI Features"]
    V3 --> FutureMobile["Future Mobile App"]
    V3 --> FutureTeacher["Future Teacher Portal"]
    V3 --> FutureParent["Future Parent Portal"]
```
