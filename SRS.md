# Software Requirements Specification (SRS)

## StudySphere AI

**Version:** 1.0
**Status:** Draft for Review
**Standard followed:** IEEE 830 / ISO 29148 structure (adapted for a solo-developer startup project)

---

## Table of Contents

1. [Introduction](#1-introduction)
   - 1.1 [Purpose](#11-purpose)
   - 1.2 [Scope](#12-scope)
   - 1.3 [Definitions, Acronyms, and Abbreviations](#13-definitions-acronyms-and-abbreviations)
   - 1.4 [References](#14-references)
2. [Overall Description](#2-overall-description)
   - 2.1 [Product Perspective](#21-product-perspective)
   - 2.2 [Product Functions](#22-product-functions)
   - 2.3 [User Characteristics](#23-user-characteristics)
   - 2.4 [Assumptions](#24-assumptions)
   - 2.5 [Constraints](#25-constraints)
   - 2.6 [Dependencies](#26-dependencies)
3. [Functional Requirements](#3-functional-requirements)
4. [Non-Functional Requirements](#4-non-functional-requirements)
5. [AI Requirements](#5-ai-requirements)
6. [Security Requirements](#6-security-requirements)
7. [Performance Requirements](#7-performance-requirements)
8. [Future Requirements](#8-future-requirements)
9. [Acceptance Criteria](#9-acceptance-criteria)
10. [Traceability Notes](#10-traceability-notes)

---

## 1. Introduction

### 1.1 Purpose

This document specifies the functional and non-functional requirements for **StudySphere AI**, Release 1 (Biological Science stream). It is intended to:

- Serve as the single source of truth for *what* the system must do, before *how* it is built.
- Provide requirement IDs that are referenced throughout the rest of the documentation package (architecture, API spec, workflow, checklist) so every artifact stays traceable to a requirement.
- Give a solo developer a concrete, unambiguous target to build against and test against.

### 1.2 Scope

**In scope for Release 1 (V1/V1.5, see [`FEATURE_ROADMAP.md`](./FEATURE_ROADMAP.md)):**

- Student registration/authentication
- Study plan and task management
- Document upload (PDF, PPTX, DOCX, images, handwritten notes)
- RAG-based Q&A over uploaded documents
- AI tutoring, summarization, and explanation
- Quiz generation and weak-area detection
- Study rooms with collaborative AI assistance
- Progress tracking and motivational support
- Biological Science stream content (Biology, Chemistry, Physics)

**Out of scope for Release 1** (deferred — see Section 8):

- Additional streams (Mathematics, Commerce, Arts, Technology)
- Native mobile applications
- Teacher and Parent portals
- Offline mode
- Voice-based tutoring
- Payment/subscription billing

### 1.3 Definitions, Acronyms, and Abbreviations

| Term | Definition |
|---|---|
| A/L | Advanced Level (post-secondary academic qualification) |
| RAG | Retrieval-Augmented Generation |
| LLM | Large Language Model |
| Agent | An autonomous LangGraph node with a defined responsibility (e.g., Quiz Agent) |
| Supervisor Agent | The orchestrating agent that routes a request to the correct specialized agent |
| Vector DB | Database optimized for storing and querying embedding vectors (ChromaDB/Qdrant) |
| Embedding | Numerical vector representation of text used for semantic search |
| Study Room | A virtual space where multiple students collaborate, optionally with AI assistance |
| Weak Area | A topic/subtopic where a student's quiz/task performance is below a defined threshold |
| JWT | JSON Web Token, used for stateless authentication |
| FR | Functional Requirement |
| NFR | Non-Functional Requirement |

### 1.4 References

- IEEE Std 830-1998 — Recommended Practice for Software Requirements Specifications
- LangChain documentation
- LangGraph documentation
- Project `README.md`

---

## 2. Overall Description

### 2.1 Product Perspective

The platform is a new, standalone web product. It is not a plugin or extension to an existing system. It consists of:

- A **frontend SPA** (React) consumed by students via browser.
- A **backend REST API** (FastAPI) handling business logic, persistence, and orchestration of the AI layer.
- An **AI orchestration layer** (LangChain + LangGraph) composed of multiple cooperating agents.
- A **vector database** for semantic retrieval over user-uploaded content.
- A **relational database** (PostgreSQL) for all structured, transactional data.

### 2.2 Product Functions

High-level function groups (each expanded into FRs in Section 3):

1. Account & Authentication
2. Study Planning & Task Management
3. Document Upload & Management
4. RAG-based Question Answering
5. AI Tutoring & Summarization
6. Quiz Generation & Evaluation
7. Progress Tracking & Weak-Area Detection
8. Recommendations & Revision Strategy
9. Study Rooms & Collaboration
10. Motivation & Engagement
11. Administration

### 2.3 User Characteristics

| User Type | Description | Technical Proficiency | Primary Goals |
|---|---|---|---|
| Student (primary) | A/L student in the Biological Science stream | Low–medium | Study efficiently, get help understanding material, track progress |
| Admin (Release 1, minimal) | Platform owner/operator | High | Monitor usage, manage content/subjects, moderate study rooms |
| Teacher (future) | Subject teacher | Medium | Assign content, monitor class progress |
| Parent (future) | Guardian of a student | Low | Monitor child's progress |

> Release 1 implements **Student** and a minimal **Admin** role only. Teacher and Parent roles are placeholders in the data model (see [`DATABASE_DESIGN.md`](./DATABASE_DESIGN.md)) but are not functionally implemented.

### 2.4 Assumptions

- Students have access to a modern browser and a stable internet connection.
- Students primarily use the platform on laptop/desktop, with mobile-responsive support but no offline mode in V1.
- Gemini API (or an equivalent LLM provider behind the abstraction layer) is available and within free/paid quota during development.
- Uploaded documents are predominantly in English and/or Sinhala/Tamil typed or scanned text; OCR accuracy for handwritten notes is "best effort," not guaranteed perfect.
- The initial user base is small enough (hundreds, not millions, of concurrent users) that a single-region deployment is sufficient for V1.

### 2.5 Constraints

- Solo-developer team — documentation, scope, and phasing must account for limited parallel capacity.
- Must use the technology stack defined in `README.md` (React/TS/FastAPI/PostgreSQL/LangChain/LangGraph).
- Must remain stream-agnostic architecturally, even though only one stream ships in V1.
- LLM and embedding calls incur per-token cost; system must support cost-control mechanisms (rate limiting, caching, model tiering).
- Development vector store (ChromaDB) and production vector store (Qdrant) differ — abstraction must hide this from application code.

### 2.6 Dependencies

| Dependency | Risk if Unavailable | Mitigation |
|---|---|---|
| Google Gemini API | AI features fail | LLM provider abstraction allows fallback provider |
| HuggingFace Embeddings (hosted or local) | RAG/embeddings fail | Support local embedding model as fallback |
| PostgreSQL hosting | Total outage | Managed provider with backups/SLA |
| Qdrant Cloud (prod) | RAG search degraded | Dev fallback to self-hosted Qdrant via Docker |
| Vercel / Railway | Deployment outage | Standard Docker images are portable to any host |

---

## 3. Functional Requirements

> Each FR includes priority: **Must (M)**, **Should (S)**, **Could (C)** — using MoSCoW prioritization, recommended over plain numbered priority because it directly informs the phasing in `PROJECT_WORKFLOW.md` and `FEATURE_ROADMAP.md`.

### 3.1 Account & Authentication

| ID | Requirement | Priority |
|---|---|---|
| FR-001 | The system shall allow a new user to register with email, password, full name, and stream selection. | M |
| FR-002 | The system shall verify email uniqueness at registration and reject duplicates with a clear error. | M |
| FR-003 | The system shall allow a registered user to log in with email and password, returning a JWT access token and refresh token. | M |
| FR-004 | The system shall allow a user to log out, invalidating the refresh token. | M |
| FR-005 | The system shall allow a user to reset a forgotten password via email-based verification. | S |
| FR-006 | The system shall allow a user to update their profile (name, avatar, stream, subjects). | S |
| FR-007 | The system shall support role-based access control distinguishing Student and Admin roles. | M |

### 3.2 Study Planning & Task Management

| ID | Requirement | Priority |
|---|---|---|
| FR-010 | The system shall allow a student to request an AI-generated study plan based on selected subjects, exam date, and available study hours. | M |
| FR-011 | The system shall allow a student to manually create, edit, and delete study plan entries. | M |
| FR-012 | The system shall allow a student to create, edit, complete, and delete daily/weekly tasks. | M |
| FR-013 | The system shall allow a student to view a calendar/list view of upcoming tasks. | S |
| FR-014 | The system shall allow the Planner Agent to regenerate or adjust a plan when a student falls behind schedule. | S |

### 3.3 Document Upload & Management

| ID | Requirement | Priority |
|---|---|---|
| FR-020 | The system shall allow a student to upload documents in PDF, PPTX, DOCX, and image formats. | M |
| FR-021 | The system shall allow a student to upload handwritten notes as images, processed via OCR. | S |
| FR-022 | The system shall validate file type and size before accepting an upload (see NFR for limits). | M |
| FR-023 | The system shall extract text content from uploaded documents and chunk it for embedding. | M |
| FR-024 | The system shall allow a student to view, rename, organize (by subject/topic), and delete uploaded documents. | S |
| FR-025 | The system shall associate each uploaded document with the owning student and, optionally, a subject/topic tag. | M |

### 3.4 RAG-Based Question Answering

| ID | Requirement | Priority |
|---|---|---|
| FR-030 | The system shall allow a student to ask natural-language questions about a specific uploaded document. | M |
| FR-031 | The system shall retrieve relevant chunks from the vector store and generate an answer grounded in retrieved content. | M |
| FR-032 | The system shall cite or reference which part/page of the source document an answer was derived from, where feasible. | S |
| FR-033 | The system shall maintain conversational context within a chat session about a document. | M |
| FR-034 | The system shall gracefully respond when no relevant content is found, rather than hallucinating an answer. | M |

### 3.5 AI Tutoring & Summarization

| ID | Requirement | Priority |
|---|---|---|
| FR-040 | The system shall generate a concise summary of an uploaded document on request. | M |
| FR-041 | The system shall generate an explanation of a concept at a difficulty level appropriate to A/L students. | M |
| FR-042 | The system shall allow a student to ask general subject questions not tied to an uploaded document (general tutoring mode). | S |

### 3.6 Quiz Generation & Evaluation

| ID | Requirement | Priority |
|---|---|---|
| FR-050 | The system shall generate a quiz (MCQ and/or short-answer) from a selected document or topic. | M |
| FR-051 | The system shall allow a student to attempt a generated quiz and receive a score. | M |
| FR-052 | The system shall store quiz attempt history per student, per topic. | M |
| FR-053 | The system shall provide explanations for incorrect quiz answers. | S |

### 3.7 Progress Tracking & Weak-Area Detection

| ID | Requirement | Priority |
|---|---|---|
| FR-060 | The system shall track study time, tasks completed, and quiz performance per student. | M |
| FR-061 | The system shall identify weak topics based on quiz performance thresholds. | M |
| FR-062 | The system shall display a progress dashboard summarizing statistics across subjects. | M |

### 3.8 Recommendations & Revision Strategy

| ID | Requirement | Priority |
|---|---|---|
| FR-070 | The system shall recommend revision priorities based on identified weak areas and exam proximity. | S |
| FR-071 | The system shall recommend study methods (e.g., spaced repetition schedule) based on student behavior patterns. | C |

### 3.9 Study Rooms & Collaboration

| ID | Requirement | Priority |
|---|---|---|
| FR-080 | The system shall allow a student to create or join a study room. | S |
| FR-081 | The system shall allow real-time or near-real-time text discussion within a study room. | S |
| FR-082 | The system shall allow students within a study room to invoke the AI assistant with shared context visible to all room members. | S |
| FR-083 | The system shall allow a room owner to manage membership (invite/remove). | C |

### 3.10 Motivation & Engagement

| ID | Requirement | Priority |
|---|---|---|
| FR-090 | The system shall send motivational messages based on activity patterns (e.g., inactivity, streaks). | C |
| FR-091 | The system shall display streaks and achievement indicators for consistent study activity. | C |

### 3.11 Administration

| ID | Requirement | Priority |
|---|---|---|
| FR-100 | The system shall allow an Admin to view aggregate platform usage statistics. | S |
| FR-101 | The system shall allow an Admin to manage subject/topic taxonomy data. | S |
| FR-102 | The system shall allow an Admin to moderate study room content (view/remove flagged messages). | C |

---

## 4. Non-Functional Requirements

| ID | Category | Requirement |
|---|---|---|
| NFR-001 | Usability | The UI shall be usable by a student with no technical background, requiring no training documentation for core flows (registration, upload, ask question). |
| NFR-002 | Responsiveness | The frontend shall be responsive across desktop, tablet, and mobile viewport widths (≥360px). |
| NFR-003 | Availability | The platform shall target 99% uptime for V1 (excluding planned maintenance). |
| NFR-004 | Maintainability | Backend code shall follow a layered structure (routes → services → models) to keep business logic testable and decoupled from HTTP concerns. |
| NFR-005 | Portability | The system shall run identically (modulo config) in local Docker, staging, and production via environment variables — no hardcoded environment-specific values. |
| NFR-006 | Scalability | The architecture shall allow horizontal scaling of the backend API and AI workers independently of the database tier. |
| NFR-007 | Observability | The system shall log all AI agent invocations with input/output metadata (excluding sensitive PII) for debugging and quality monitoring. |
| NFR-008 | File Limits | The system shall reject uploads exceeding 25 MB per file by default (configurable). |
| NFR-009 | Internationalization (future-ready) | Text strings in the frontend shall be structured to support future i18n without architectural rework. |
| NFR-010 | Data Retention | Uploaded documents and derived embeddings shall be deletable on user request (supports right-to-erasure). |

---

## 5. AI Requirements

| ID | Requirement |
|---|---|
| AI-001 | The system shall use a Supervisor Agent to route each AI request to the correct specialized agent based on intent classification. |
| AI-002 | The RAG Agent shall retrieve the top-k most relevant document chunks using vector similarity search before generating an answer. |
| AI-003 | All LLM calls shall pass through a provider-agnostic abstraction layer (LangChain chat model interface), not direct SDK calls, to allow provider swapping without code changes in agents. |
| AI-004 | The system shall cache identical or near-identical AI requests (e.g., repeated quiz generation on the same document) to reduce cost and latency where safe to do so. |
| AI-005 | The system shall apply guardrails to prevent the Tutor/RAG agents from fabricating answers when retrieval confidence is low (explicit "I don't have enough information" fallback). |
| AI-006 | The Quiz Agent shall generate quizzes with answer keys and rationale stored alongside each question for later review. |
| AI-007 | The Progress Analysis Agent shall compute weak areas using a defined, documented scoring formula (not an opaque LLM judgment) so results are explainable and testable. |
| AI-008 | The system shall enforce per-user and per-endpoint rate limits on AI-invoking routes to control cost and abuse. |
| AI-009 | The system shall support swapping the embedding model and vector store provider via configuration, without requiring re-architecture (only re-indexing). |
| AI-010 | LangGraph workflows shall define explicit fallback/error paths for agent failures (e.g., LLM timeout) rather than letting the request hang indefinitely. |

> Full design rationale: [`AI_SYSTEM_DESIGN.md`](./AI_SYSTEM_DESIGN.md).

---

## 6. Security Requirements

| ID | Requirement |
|---|---|
| SEC-001 | Passwords shall be hashed using a strong, salted algorithm (e.g., bcrypt/argon2) — never stored in plaintext. |
| SEC-002 | Authentication shall use short-lived JWT access tokens plus longer-lived refresh tokens, with refresh token rotation. |
| SEC-003 | All API endpoints (except registration/login/public health checks) shall require a valid JWT. |
| SEC-004 | The system shall enforce authorization checks so a student can only access/modify their own data (documents, plans, tasks, quiz history). |
| SEC-005 | File uploads shall be validated for MIME type and scanned/sanitized before processing to prevent malicious file execution. |
| SEC-006 | All traffic shall be served over HTTPS in staging and production. |
| SEC-007 | Secrets (API keys, JWT signing keys, DB credentials) shall be stored in environment variables or a secrets manager — never committed to source control. |
| SEC-008 | The system shall apply rate limiting to authentication endpoints to mitigate brute-force attacks. |
| SEC-009 | User-uploaded content sent to third-party LLM/embedding providers shall be governed by a documented data-handling policy disclosed to users. |
| SEC-010 | Study room messages shall be subject to basic content moderation hooks (extendable in future versions). |

---

## 7. Performance Requirements

| ID | Requirement |
|---|---|
| PERF-001 | Standard CRUD API endpoints (auth, tasks, plans) shall respond within 300ms at the 95th percentile under nominal load. |
| PERF-002 | RAG-based question answering shall return a response within 8 seconds at the 95th percentile, including retrieval and generation. |
| PERF-003 | Document upload and text extraction for a typical 20-page PDF shall complete within 30 seconds, with the upload accepted immediately and processing handled asynchronously. |
| PERF-004 | The system shall support at least 200 concurrent active users in V1 without degradation, scaling horizontally beyond that. |
| PERF-005 | Vector similarity search over a single student's document set shall complete within 500ms at the 95th percentile. |

---

## 8. Future Requirements

> Deferred beyond Release 1 — tracked here for traceability, expanded in [`FEATURE_ROADMAP.md`](./FEATURE_ROADMAP.md).

| ID | Requirement |
|---|---|
| FUT-001 | Support for additional streams: Mathematics, Commerce, Arts, Technology. |
| FUT-002 | Native mobile applications (iOS/Android). |
| FUT-003 | Teacher Portal: assign content, view class-level analytics. |
| FUT-004 | Parent Portal: monitor child's progress and engagement. |
| FUT-005 | Offline mode with local caching and sync. |
| FUT-006 | Voice-based tutoring interaction. |
| FUT-007 | Subscription/payment tiers. |
| FUT-008 | Multi-language UI (i18n) beyond English. |

---

## 9. Acceptance Criteria

The Release 1 (MVP) build is considered acceptable when:

1. All **Must (M)**-priority FRs in Section 3 are implemented and pass their corresponding test cases (see `PROJECT_WORKFLOW.md` for testing strategy per phase).
2. All NFR-001 through NFR-008 are demonstrably satisfied (manual + automated checks).
3. All SEC-001 through SEC-008 are implemented and verified via a basic security review/checklist.
4. PERF-001, PERF-002, and PERF-004 are validated under a load test with synthetic traffic.
5. A student can complete the full critical path end-to-end without error:
   *Register → Login → Create study plan → Upload a document → Ask a RAG question → Take a generated quiz → View progress dashboard.*
6. The system architecture supports adding a second stream by adding data/content only — validated by a documented "dry run" (e.g., modeling Mathematics subjects in the data layer without code changes), even if Mathematics content isn't fully populated in V1.

---

## 10. Traceability Notes

- Database entities in `DATABASE_DESIGN.md` are named to map directly to FR groups (e.g., `study_plans`, `tasks`, `documents`, `quizzes`).
- API endpoints in `API_SPECIFICATION.md` reference FR IDs in their description where applicable.
- Each phase in `PROJECT_WORKFLOW.md` lists which FR/NFR/AI/SEC IDs it delivers, so progress against this SRS is always auditable.
