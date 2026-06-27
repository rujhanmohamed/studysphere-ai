# Software Architecture Document

## StudySphere AI

**Version:** 1.0
**Companion documents:** [`SRS.md`](./SRS.md) (requirements this architecture satisfies), [`DATABASE_DESIGN.md`](./DATABASE_DESIGN.md), [`API_SPECIFICATION.md`](./API_SPECIFICATION.md), [`AI_SYSTEM_DESIGN.md`](./AI_SYSTEM_DESIGN.md)

---

## Table of Contents

1. [Architectural Goals & Drivers](#1-architectural-goals--drivers)
2. [High-Level Architecture](#2-high-level-architecture)
3. [Component Diagram](#3-component-diagram)
4. [Frontend Architecture](#4-frontend-architecture)
5. [Backend Architecture](#5-backend-architecture)
6. [AI Architecture](#6-ai-architecture)
7. [LangGraph Workflow](#7-langgraph-workflow)
8. [RAG Pipeline](#8-rag-pipeline)
9. [Database Architecture](#9-database-architecture)
10. [API Architecture](#10-api-architecture)
11. [Security Architecture](#11-security-architecture)
12. [Deployment Architecture](#12-deployment-architecture)
13. [Scalability Strategy](#13-scalability-strategy)
14. [Folder Structure](#14-folder-structure)
15. [Design Principles](#15-design-principles)
16. [Sequence Diagrams](#16-sequence-diagrams)
17. [Data Flow](#17-data-flow)

---

## 1. Architectural Goals & Drivers

| Driver | Architectural Response |
|---|---|
| Solo developer, limited time | Modular monolith (not microservices) for V1 — one deployable backend, internally well-separated |
| Must support multiple streams later (FUT-001) | Subjects/streams/topics modeled as data, not code; no stream-specific modules |
| AI cost control (AI-008) | Centralized LLM gateway with caching, rate limiting, and provider abstraction |
| RAG correctness (AI-005) | Explicit retrieval-confidence checks before generation; no silent fallback to pure LLM knowledge |
| Dev/prod parity (NFR-005) | Docker everywhere; vector store and LLM provider are swappable via config, not code |
| Scalability beyond V1 (NFR-006) | Stateless backend processes behind a load balancer; AI workloads separable into background workers |

**Key architectural decision — Modular Monolith over Microservices:**
A microservices split (e.g., separate "RAG service," "Quiz service") would add operational overhead (service discovery, distributed tracing, multiple deployments) that a solo developer cannot absorb productively in V1. Instead, the backend is a **single FastAPI application with strict internal module boundaries** (`services/`, `ai/agents/`). Each module is designed to be extractable into its own service later without redesign — see Section 13.

---

## 2. High-Level Architecture

```mermaid
flowchart TB
    subgraph Client Layer
        Browser["Student Browser (React SPA)"]
    end

    subgraph Edge
        CDN["Vercel CDN / Static Hosting"]
        LB["Backend Load Balancer (Railway)"]
    end

    subgraph Application Layer
        API["FastAPI Application"]
        Worker["Background Worker (async tasks: ingestion, OCR)"]
    end

    subgraph AI Layer
        Graph["LangGraph Orchestrator"]
        LLMGW["LLM Gateway (provider-agnostic)"]
    end

    subgraph Data Layer
        PG[(PostgreSQL)]
        VEC[(Vector Store: Chroma/Qdrant)]
        OBJ[(Object Storage: uploaded files)]
        CACHE[(Redis: cache + rate limiting)]
    end

    subgraph External
        GEMINI["Google Gemini API"]
        HF["HuggingFace Embeddings"]
    end

    Browser --> CDN
    Browser -->|HTTPS REST + JWT| LB
    LB --> API
    API --> Worker
    API --> Graph
    Graph --> LLMGW
    LLMGW --> GEMINI
    Graph --> HF
    API --> PG
    API --> OBJ
    Graph --> VEC
    API --> CACHE
    Worker --> VEC
    Worker --> OBJ
```

**Why a separate background Worker:** Document ingestion (text extraction, OCR, chunking, embedding) is I/O- and CPU-heavy and should never block the HTTP request/response cycle (PERF-003 requires upload acceptance to be immediate, with processing async). The worker is logically separate from day one, even though in V1 it may run as a background task within the same process (via FastAPI `BackgroundTasks` or a lightweight queue like `arq`/`Celery`), so it can be split into its own scaled-out process later without API contract changes.

---

## 3. Component Diagram

```mermaid
flowchart LR
    subgraph Frontend
        Auth_FE[Auth Module]
        Planner_FE[Planner Module]
        Upload_FE[Upload Module]
        Chat_FE[Chat/RAG Module]
        Quiz_FE[Quiz Module]
        Room_FE[Study Room Module]
        Dash_FE[Dashboard Module]
    end

    subgraph Backend Services
        AuthSvc[Auth Service]
        PlanSvc[Study Plan Service]
        TaskSvc[Task Service]
        DocSvc[Document Service]
        ChatSvc[Chat Service]
        QuizSvc[Quiz Service]
        RoomSvc[Study Room Service]
        ProgSvc[Progress Service]
        AdminSvc[Admin Service]
    end

    subgraph AI Agents
        Supervisor[Supervisor Agent]
        Tutor[Tutor Agent]
        Planner_AI[Planner Agent]
        RAG_AI[RAG Agent]
        Quiz_AI[Quiz Agent]
        Rec_AI[Recommendation Agent]
        Prog_AI[Progress Analysis Agent]
        Motiv_AI[Motivation Agent]
    end

    Auth_FE --> AuthSvc
    Planner_FE --> PlanSvc
    Planner_FE --> Planner_AI
    Upload_FE --> DocSvc
    Chat_FE --> ChatSvc --> Supervisor
    Quiz_FE --> QuizSvc --> Quiz_AI
    Room_FE --> RoomSvc --> Supervisor
    Dash_FE --> ProgSvc --> Prog_AI

    Supervisor --> Tutor & RAG_AI & Quiz_AI & Rec_AI & Prog_AI & Motiv_AI & Planner_AI
    RAG_AI --> DocSvc
    Prog_AI --> ProgSvc
    Rec_AI --> ProgSvc
```

---

## 4. Frontend Architecture

**Pattern:** Feature-sliced design — code organized by *feature* (auth, planner, rag, rooms, quiz) rather than by *type* (all reducers together, all components together), since feature cohesion scales better as the app grows.

| Concern | Choice | Rationale |
|---|---|---|
| Build tool | Vite | Fast HMR, minimal config vs. Webpack/CRA |
| Server state | TanStack Query | Caching, retries, and background refetch for API data — avoids hand-rolled loading/error state |
| Client/UI state | React state + Context (Zustand if complexity grows) | Avoid Redux boilerplate for a project this size |
| Styling | Tailwind CSS + shadcn/ui | Fast, consistent, accessible components without a heavy design system build |
| Routing | React Router | Standard, well-documented, supports nested/protected routes |
| HTTP | Axios with interceptors | Centralized JWT attach/refresh logic, consistent error handling |

**Protected routing:** A route guard component checks auth state (from TanStack Query's cached `/me` call or a lightweight auth context) and redirects unauthenticated users to `/login`.

**Error & loading UX:** Every data-fetching feature module defines its own loading skeleton and error boundary, rather than one global spinner — important for an AI app where some calls (RAG, quiz generation) legitimately take several seconds (PERF-002) and need explicit "AI is thinking…" states rather than looking frozen.

---

## 5. Backend Architecture

**Layered structure (NFR-004):**

```
Route (FastAPI router) → Schema validation (Pydantic) → Service (business logic) → Model (SQLAlchemy) → DB
```

| Layer | Responsibility | Must NOT do |
|---|---|---|
| Routes (`api/v1/*.py`) | Parse request, call service, shape response | Contain business logic |
| Schemas (`schemas/*.py`) | Request/response validation & serialization | Touch the database |
| Services (`services/*.py`) | Business logic, orchestration, calls into AI layer | Know about HTTP (no `Request`/`Response` objects) |
| Models (`models/*.py`) | SQLAlchemy ORM definitions | Contain business logic |
| AI (`ai/*`) | Agents, graphs, prompts, RAG pipeline | Be called directly from routes — always go through a Service |

This strict separation means: (a) services are unit-testable without spinning up HTTP, (b) the AI layer can be tested independently of FastAPI, and (c) swapping the web framework later (unlikely, but possible) would only touch the routes layer.

**Async by default:** All I/O-bound endpoints (DB queries, LLM calls, file storage) are defined as `async def` to take advantage of FastAPI's async event loop, since the platform's bottlenecks are I/O (network calls to Gemini, HuggingFace, Postgres), not CPU.

---

## 6. AI Architecture

```mermaid
flowchart TB
    Request["Incoming AI Request (chat, quiz, plan, etc.)"]
    Supervisor["Supervisor Agent\n(intent classification + routing)"]

    Request --> Supervisor

    Supervisor -->|"general subject question"| Tutor[Tutor Agent]
    Supervisor -->|"question about a document"| RAGAgent[RAG Agent]
    Supervisor -->|"create/adjust plan"| Planner[Planner Agent]
    Supervisor -->|"generate quiz"| QuizAgent[Quiz Agent]
    Supervisor -->|"what should I revise"| RecAgent[Recommendation Agent]
    Supervisor -->|"analyze performance"| ProgAgent[Progress Analysis Agent]
    Supervisor -->|"engagement nudge"| MotivAgent[Motivation Agent]

    RAGAgent --> VectorSearch[(Vector Store)]
    ProgAgent --> DB[(PostgreSQL: quiz/task history)]
    RecAgent --> ProgAgent

    Tutor --> LLMGW[LLM Gateway]
    RAGAgent --> LLMGW
    Planner --> LLMGW
    QuizAgent --> LLMGW
    RecAgent --> LLMGW
    MotivAgent --> LLMGW

    LLMGW --> Gemini[Google Gemini]
```

**Agent responsibility table** (detailed further in [`AI_SYSTEM_DESIGN.md`](./AI_SYSTEM_DESIGN.md)):

| Agent | Responsibility | Reads From | Satisfies |
|---|---|---|---|
| Supervisor | Classify intent, route to specialist agent, aggregate response | — | AI-001 |
| Tutor | General subject explanations not tied to a document | LLM only | FR-041, FR-042 |
| RAG | Answer questions grounded in a student's uploaded documents | Vector store | FR-030–034, AI-002, AI-005 |
| Planner | Generate/adjust personalized study plans | Study plan + task history | FR-010, FR-014 |
| Quiz | Generate quizzes with answer keys | Document content or topic syllabus | FR-050, AI-006 |
| Recommendation | Suggest revision priorities/strategies | Progress Agent output | FR-070, FR-071 |
| Progress Analysis | Compute weak areas from quiz/task data | PostgreSQL | FR-061, AI-007 |
| Motivation | Generate engagement nudges | Activity logs | FR-090 |

**LLM Gateway:** A single internal module wraps all calls to Gemini via LangChain's chat model interface (AI-003). It is responsible for: provider selection, retries/timeouts, response caching (AI-004), and rate limiting (AI-008). No agent calls the Gemini SDK directly — every agent depends on the gateway's interface, which can be backed by any LangChain-compatible provider.

---

## 7. LangGraph Workflow

The Supervisor and specialist agents are implemented as nodes in a **LangGraph state graph**, not a fixed if/else chain — this allows conditional branching, retries, and shared state (e.g., student profile, conversation memory) to flow naturally between agents.

```mermaid
stateDiagram-v2
    [*] --> ClassifyIntent
    ClassifyIntent --> RouteToAgent

    RouteToAgent --> TutorNode: general_question
    RouteToAgent --> RAGNode: document_question
    RouteToAgent --> PlannerNode: plan_request
    RouteToAgent --> QuizNode: quiz_request
    RouteToAgent --> RecNode: recommendation_request
    RouteToAgent --> ProgNode: progress_request

    RAGNode --> CheckRetrievalConfidence
    CheckRetrievalConfidence --> GenerateGroundedAnswer: confidence_high
    CheckRetrievalConfidence --> FallbackNoAnswer: confidence_low

    TutorNode --> FormatResponse
    PlannerNode --> FormatResponse
    QuizNode --> FormatResponse
    RecNode --> FormatResponse
    ProgNode --> FormatResponse
    GenerateGroundedAnswer --> FormatResponse
    FallbackNoAnswer --> FormatResponse

    FormatResponse --> [*]

    note right of CheckRetrievalConfidence
        Implements AI-005: never silently
        fall back to ungrounded LLM knowledge
    end note
```

**Failure handling within the graph:**

- Each node wraps its LLM/embedding call with a timeout + retry (exponential backoff, max 2 retries).
- If a node exhausts retries, it transitions to a dedicated `ErrorNode` that returns a structured, user-friendly error rather than propagating a raw exception (AI-010).
- The Supervisor logs every routing decision and node outcome for observability (NFR-007).

---

## 8. RAG Pipeline

```mermaid
flowchart LR
    Upload[Document Upload] --> Extract[Text Extraction\n(PDF/DOCX/PPTX parser, OCR for images)]
    Extract --> Chunk[Chunking\n(semantic/recursive splitter)]
    Chunk --> Embed[Embedding\n(HuggingFace model)]
    Embed --> Store[(Vector Store)]

    Query[Student Question] --> EmbedQuery[Embed Query]
    EmbedQuery --> Search[Similarity Search\ntop-k chunks]
    Store --> Search
    Search --> Confidence{Confidence\nabove threshold?}
    Confidence -->|Yes| Augment[Augment Prompt\nwith retrieved chunks]
    Confidence -->|No| NoAnswer[Return\n'insufficient information']
    Augment --> Generate[LLM Generation]
    Generate --> Answer[Grounded Answer\n+ source reference]
```

**Design decisions:**

- **Chunking strategy:** Recursive character/semantic chunking (~500–800 tokens per chunk with overlap) balances retrieval precision against context window cost. Chunk size is configurable, not hardcoded, since optimal size differs by document type (dense Chemistry notes vs. slide-style Biology decks).
- **Per-student isolation:** Each student's documents are embedded into vector-store collections/namespaces scoped to their user ID, so retrieval never crosses between students — both a privacy requirement and a relevance requirement (SEC-004 extended to the vector layer).
- **Confidence thresholding (AI-005):** Similarity scores below a configured threshold trigger the "insufficient information" path rather than letting the LLM improvise from general knowledge, which would undermine trust in the RAG feature specifically.
- **Dev → Prod swap:** The RAG pipeline interacts with vector storage through a small repository interface (`VectorStoreRepository`) implemented once for ChromaDB and once for Qdrant. Application code never imports ChromaDB or Qdrant SDKs directly — only the repository interface. Switching is a configuration change (`VECTOR_DB_PROVIDER=qdrant`), not a code change.

---

## 9. Database Architecture

Full schema in [`DATABASE_DESIGN.md`](./DATABASE_DESIGN.md). Architectural highlights:

- **Single PostgreSQL instance** for all relational data — students, plans, tasks, documents (metadata only — binary content lives in object storage), quizzes, attempts, study rooms, messages.
- **Stream/subject taxonomy as data:** `streams`, `subjects`, `topics` tables, not hardcoded enums — this is the core mechanism that satisfies FR/FUT-001 (multi-stream support) without architecture changes.
- **Document binary content** is stored in object storage (S3-compatible), with only metadata and a storage key in PostgreSQL — keeps the relational database lean and backups fast.
- **Vector store is intentionally NOT the source of truth** for document content — it stores embeddings + chunk text + a foreign reference (`document_id`) back to PostgreSQL, so re-indexing or migrating vector providers never risks losing canonical data.

---

## 10. API Architecture

- **Style:** REST over JSON, versioned under `/api/v1/`.
- **Resource-oriented routes**, grouped by domain (auth, users, study-plans, tasks, documents, chats, quizzes, study-rooms, progress, recommendations, admin) — full contract in [`API_SPECIFICATION.md`](./API_SPECIFICATION.md).
- **Streaming responses** for AI chat/RAG endpoints, using Server-Sent Events (SSE) or chunked responses, so the frontend can render tokens incrementally rather than waiting for the full 8-second (PERF-002) generation to complete — significantly improves perceived performance even though total latency is unchanged.
- **Pagination:** All list endpoints use cursor or offset/limit pagination by default to avoid unbounded result sets as data grows.
- **Idempotency:** Mutating endpoints that may be retried by the frontend (e.g., quiz submission) accept an idempotency key to avoid duplicate side effects.

---

## 11. Security Architecture

```mermaid
flowchart TB
    Client -->|HTTPS| WAF[Edge/HTTPS termination]
    WAF --> RateLimiter[Rate Limiter\n(Redis-backed)]
    RateLimiter --> AuthMW[JWT Auth Middleware]
    AuthMW --> RBAC[Role/Ownership Check]
    RBAC --> Route[Route Handler]
    Route --> Service[Service Layer]
    Service --> DB[(PostgreSQL — parameterized queries via SQLAlchemy)]
```

Key points (mapped to SEC-001–010 in `SRS.md`):

- JWT access tokens are short-lived (30 min default); refresh tokens are rotated on use and stored hashed.
- Every resource-fetching service method takes the requesting user's ID and filters at the query level (`WHERE owner_id = :current_user_id`) rather than filtering after fetch — eliminates an entire class of authorization bugs.
- File uploads are validated by content-type sniffing (not just file extension) before processing, and processed in an isolated worker context.
- All secrets are injected via environment variables; `.env` files are gitignored; production secrets live in the hosting platform's secret manager.

---

## 12. Deployment Architecture

```mermaid
flowchart LR
    Dev["Local Dev\n(Docker Compose)"] -->|git push| GH[GitHub Repository]
    GH --> CI["GitHub Actions CI\nLint + Test + Build"]
    CI -->|on main merge| CD_FE[Deploy Frontend to Vercel]
    CI -->|on main merge| CD_BE[Build & Push Docker Image]
    CD_BE --> Railway[Deploy to Railway]
    Railway --> Prod_PG[(Managed PostgreSQL)]
    Railway --> Prod_Qdrant[(Qdrant Cloud)]
    Railway --> Prod_Storage[(Object Storage)]
```

- **Frontend:** Static build deployed to Vercel, auto-deployed from `main`; preview deployments on PRs.
- **Backend:** Dockerized FastAPI app deployed to Railway (or equivalent); horizontal scaling via Railway's replica configuration once load requires it.
- **Database:** Managed PostgreSQL with automated daily backups and point-in-time recovery.
- **Vector DB:** ChromaDB locally/in CI; Qdrant Cloud in staging/production.
- **Secrets:** Managed via the hosting platform's environment variable / secrets UI, injected at deploy time.

---

## 13. Scalability Strategy

| Bottleneck (anticipated) | Mitigation |
|---|---|
| LLM call latency/cost at scale | Caching layer (Redis) for repeatable requests; model tiering (cheaper model for classification, stronger model for generation) |
| Document ingestion CPU load | Move ingestion from in-process background task to a dedicated worker pool (Celery/arq) — module boundary already supports this without API changes |
| Vector search latency at large per-student corpus size | Qdrant supports horizontal scaling and payload filtering; per-student namespacing keeps individual searches fast regardless of total platform-wide data volume |
| Backend CPU/IO under concurrent users | Stateless FastAPI processes behind a load balancer; scale replicas horizontally — no server-side session state to complicate this |
| Database read load (dashboards, progress) | Add read replicas and/or materialized views for aggregate statistics once usage justifies it |
| Multi-stream expansion (FUT-001) | No architectural change required — new streams/subjects/topics are inserted as data; only content authoring work is needed |

**Extraction path to microservices (if ever needed):** Because services and AI agents are already isolated modules with clear interfaces, any one of them (most likely the RAG ingestion pipeline, given its CPU cost) can be extracted into its own deployable service behind the same internal interface, with zero change to the routes or other services that depend on it.

---

## 14. Folder Structure

> Mirrors `README.md`, expanded with AI-layer detail relevant to this document.

```text
backend/app/
├── api/v1/
│   ├── auth.py
│   ├── users.py
│   ├── study_plans.py
│   ├── tasks.py
│   ├── documents.py
│   ├── chats.py
│   ├── quizzes.py
│   ├── study_rooms.py
│   ├── progress.py
│   ├── recommendations.py
│   └── admin.py
├── core/
│   ├── config.py
│   ├── security.py
│   └── deps.py
├── models/
├── schemas/
├── services/
│   ├── auth_service.py
│   ├── study_plan_service.py
│   ├── document_service.py
│   ├── quiz_service.py
│   ├── progress_service.py
│   └── study_room_service.py
├── ai/
│   ├── llm_gateway.py
│   ├── agents/
│   │   ├── supervisor.py
│   │   ├── tutor.py
│   │   ├── rag_agent.py
│   │   ├── planner_agent.py
│   │   ├── quiz_agent.py
│   │   ├── recommendation_agent.py
│   │   ├── progress_agent.py
│   │   └── motivation_agent.py
│   ├── graphs/
│   │   └── main_graph.py
│   ├── rag/
│   │   ├── extraction.py
│   │   ├── chunking.py
│   │   ├── embeddings.py
│   │   └── vector_store_repository.py
│   └── prompts/
├── db/
│   ├── session.py
│   └── base.py
└── main.py
```

---

## 15. Design Principles

1. **Stream-agnostic by construction** — no code references "Biology" or "Chemistry" directly; everything flows through the `streams`/`subjects`/`topics` data model.
2. **Provider abstraction everywhere it might change** — LLM provider, embedding model, vector store: all swappable via configuration, never hardcoded SDK calls scattered through business logic.
3. **Service layer owns business logic, not routes** — testability and future framework portability.
4. **Explicit failure paths over silent fallback** — especially for AI correctness (AI-005, AI-010); the system should say "I don't know" rather than guess.
5. **Async-first I/O** — because the system's bottlenecks are network calls, not computation.
6. **Data ownership filtering at the query level** — authorization is enforced where data is fetched, not as an afterthought.
7. **Everything observable** — every AI agent invocation is logged with enough metadata to debug quality issues after the fact.

---

## 16. Sequence Diagrams

### 16.1 Student asks a question about an uploaded document (RAG)

```mermaid
sequenceDiagram
    participant U as Student (Browser)
    participant API as FastAPI
    participant SUP as Supervisor Agent
    participant RAG as RAG Agent
    participant VEC as Vector Store
    participant LLM as LLM Gateway

    U->>API: POST /chats/{id}/messages {question}
    API->>SUP: invoke(question, context)
    SUP->>RAG: route(document_question)
    RAG->>VEC: similarity_search(query_embedding, top_k)
    VEC-->>RAG: relevant chunks + scores
    alt confidence high
        RAG->>LLM: generate(prompt + chunks)
        LLM-->>RAG: grounded answer
    else confidence low
        RAG-->>SUP: "insufficient information"
    end
    SUP-->>API: final response
    API-->>U: streamed answer (SSE)
```

### 16.2 Student uploads a document

```mermaid
sequenceDiagram
    participant U as Student (Browser)
    participant API as FastAPI
    participant SVC as Document Service
    participant OBJ as Object Storage
    participant W as Background Worker
    participant VEC as Vector Store

    U->>API: POST /documents (multipart file)
    API->>SVC: validate + create document record (status=processing)
    SVC->>OBJ: store raw file
    SVC-->>API: 202 Accepted {document_id, status: processing}
    API-->>U: immediate response
    SVC->>W: enqueue ingestion job
    W->>OBJ: fetch file
    W->>W: extract text + chunk
    W->>VEC: embed + store chunks
    W->>SVC: update document status=ready
```

### 16.3 Student generates and takes a quiz

```mermaid
sequenceDiagram
    participant U as Student
    participant API as FastAPI
    participant QSvc as Quiz Service
    participant QAgent as Quiz Agent
    participant LLM as LLM Gateway
    participant DB as PostgreSQL

    U->>API: POST /quizzes {document_id or topic_id}
    API->>QSvc: generate_quiz()
    QSvc->>QAgent: invoke(source content)
    QAgent->>LLM: generate questions + answer key
    LLM-->>QAgent: structured quiz JSON
    QAgent-->>QSvc: quiz object
    QSvc->>DB: persist quiz + questions
    QSvc-->>API: quiz (without answers)
    API-->>U: render quiz
    U->>API: POST /quizzes/{id}/attempts {answers}
    API->>QSvc: grade(answers)
    QSvc->>DB: persist attempt + score
    QSvc-->>API: result + explanations
    API-->>U: show score & explanations
```

---

## 17. Data Flow

```mermaid
flowchart TD
    A[Student Action] --> B{Type of Action}
    B -->|CRUD: plans/tasks| C[Service Layer] --> D[(PostgreSQL)]
    B -->|Upload| E[Document Service] --> F[(Object Storage)]
    E --> G[Background Worker] --> H[(Vector Store)]
    B -->|AI Request| I[Supervisor Agent]
    I --> J[Specialist Agent]
    J -->|may read| D
    J -->|may read| H
    J --> K[LLM Gateway] --> L[Gemini API]
    L --> J --> I --> M[API Response]
    D --> M
    M --> N[Student Browser]
```

This single diagram is the canonical reference for "where does data live and how does it move" — every new feature added to the platform should be checked against this flow to confirm it doesn't introduce an inconsistent path (e.g., an agent writing directly to the database, bypassing the service layer).
