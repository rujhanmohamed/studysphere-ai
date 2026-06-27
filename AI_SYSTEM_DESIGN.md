# AI System Design

## StudySphere AI

**Version:** 1.0
**Companion documents:** [`SRS.md`](./SRS.md) (AI-001–010), [`SOFTWARE_ARCHITECTURE.md`](./SOFTWARE_ARCHITECTURE.md) (§6–8), [`DATABASE_DESIGN.md`](./DATABASE_DESIGN.md)

---

## Table of Contents

1. [Why a Multi-Agent System](#1-why-a-multi-agent-system)
2. [LangChain — Role in This System](#2-langchain--role-in-this-system)
3. [LangGraph — Role in This System](#3-langgraph--role-in-this-system)
4. [Retrieval-Augmented Generation (RAG)](#4-retrieval-augmented-generation-rag)
5. [Embeddings](#5-embeddings)
6. [Vector Search](#6-vector-search)
7. [Prompt Templates](#7-prompt-templates)
8. [Memory](#8-memory)
9. [Agents](#9-agents)
10. [Agent Responsibilities](#10-agent-responsibilities)
11. [Agent Communication](#11-agent-communication)
12. [Workflow](#12-workflow)
13. [Failure Handling](#13-failure-handling)
14. [Cost Control Strategy](#14-cost-control-strategy)
15. [Future Improvements](#15-future-improvements)

---

## 1. Why a Multi-Agent System

A single "do everything" prompt to one LLM call is tempting but breaks down quickly for this platform because:

- Different tasks need fundamentally different **inputs** (a quiz needs source content + answer-key formatting; a study plan needs the student's calendar and historical pace; a RAG answer needs retrieved chunks).
- Different tasks need different **failure-handling semantics** (a hallucinated tutor explanation is mildly bad; a hallucinated RAG answer that claims to be "from your notes" is a trust-breaking bug — AI-005).
- Different tasks benefit from different **model tiers** — intent classification is cheap and fast; quiz generation with structured output benefits from a stronger model; this only becomes possible to optimize independently if each concern is its own agent/node.
- **Routing logic itself is non-trivial** — many student messages are ambiguous ("can you help me with photosynthesis?" could mean "explain it" [Tutor] or "explain it from my uploaded notes" [RAG] depending on whether a document is open). A dedicated Supervisor agent owns this decision so it isn't duplicated/inconsistent across every other agent.

This is why the system is built as a **graph of cooperating agents**, orchestrated by LangGraph, rather than one monolithic prompt.

---

## 2. LangChain — Role in This System

LangChain is used for its **building blocks**, not as a monolithic framework controlling the whole app:

| LangChain Component | Used For |
|---|---|
| Chat model interface (`BaseChatModel`) | Provider abstraction — every agent talks to this interface, never the Gemini SDK directly (AI-003) |
| Prompt templates (`ChatPromptTemplate`) | Versioned, parameterized prompts per agent (Section 7) |
| Output parsers (`PydanticOutputParser` / structured output) | Forcing agents like Quiz Agent to return validated JSON, not free text that needs fragile regex parsing |
| Document loaders & text splitters | PDF/DOCX/PPTX parsing and chunking in the RAG ingestion pipeline |
| Embeddings interface (`Embeddings`) | Abstracts the HuggingFace embedding model the same way the chat model interface abstracts Gemini |
| Vector store interface (`VectorStore`) | Common interface implemented by both the Chroma and Qdrant backends |

**What LangChain is deliberately NOT used for:** end-to-end agent orchestration. LangChain's own higher-level "agent" abstractions (tool-calling ReAct loops, etc.) are avoided as the *top-level* orchestration mechanism in favor of LangGraph, because this system's control flow (classify → route → conditionally branch on confidence → format) is best expressed as an explicit state graph, not an implicit reasoning loop — explicit graphs are easier to test, debug, and reason about for a solo developer.

---

## 3. LangGraph — Role in This System

LangGraph models the entire AI request lifecycle as a **directed graph of nodes operating on shared state**:

```python
class GraphState(TypedDict):
    user_id: str
    input_text: str
    intent: str | None
    document_id: str | None
    retrieved_chunks: list[dict] | None
    retrieval_confidence: float | None
    agent_response: str | None
    sources: list[dict] | None
    error: str | None
```

**Why a typed shared state instead of passing data agent-to-agent directly:** every node reads/writes a single well-defined state object. This makes the graph trivially debuggable (dump the state at any node) and makes adding a new agent/node a matter of adding a state-transition function, not threading new parameters through every existing function signature.

**Key LangGraph capabilities this system relies on:**

1. **Conditional edges** — e.g., routing to different agents based on `intent`, or branching on `retrieval_confidence` (implements AI-005 structurally, not just via prompt instruction).
2. **Checkpointing** — graph state can be persisted mid-execution, which is the foundation for supporting multi-turn conversations (Section 8) and for resuming after a transient failure.
3. **Cycles (used sparingly)** — the Planner Agent's "regenerate plan" flow can loop back through a validation node before finalizing, rather than every agent being strictly one-shot.

---

## 4. Retrieval-Augmented Generation (RAG)

### 4.1 Why RAG instead of fine-tuning or long-context stuffing

| Approach | Why Rejected / Accepted |
|---|---|
| Fine-tuning a model per student | Impractical cost/latency for a solo-developer project; doesn't scale per-student |
| Stuffing entire documents into context | Works for short notes, breaks down for large PDFs/textbook chapters; expensive per call; no source attribution |
| **RAG (accepted)** | Scales to large per-student document libraries; cheap per-query (only relevant chunks sent); supports source attribution (FR-032) |

### 4.2 Ingestion Pipeline (recap from `SOFTWARE_ARCHITECTURE.md` §8, detailed here)

1. **Extraction** — format-specific parsers (PDF text layer extraction with OCR fallback for scanned/handwritten pages; `python-pptx` for slides; `python-docx` for Word).
2. **Cleaning** — strip headers/footers/page numbers where detectable, normalize whitespace.
3. **Chunking** — recursive splitter, ~500–800 tokens, ~10–15% overlap. Overlap is necessary because a concept explained across a chunk boundary should not lose retrievability.
4. **Embedding** — each chunk embedded via the configured HuggingFace model.
5. **Storage** — chunk text + metadata (`document_id`, `chunk_index`, `subject_id`) stored in PostgreSQL (`document_chunks`); vector stored in the vector store keyed by a `vector_id` that round-trips back to the `document_chunks.id`.

### 4.3 Query-Time Pipeline

1. Embed the student's question with the same embedding model used at ingestion (critical — mismatched embedding models silently destroy retrieval quality).
2. Similarity search scoped to `user_id` (and optionally `document_id` if the chat is document-specific) — top-k (default k=5).
3. Compute an aggregate confidence score from similarity scores of returned chunks.
4. **Branch on confidence threshold** (default 0.6, tunable):
   - **Above threshold:** assemble an augmented prompt with retrieved chunks + the question, generate a grounded answer, attach source references.
   - **Below threshold:** return a structured "insufficient information" response — never silently fall back to the LLM's general knowledge while implying it came from the student's notes.
5. Persist the exchange (`chat_messages`) including `retrieval_confidence` for observability and future tuning.

---

## 5. Embeddings

- **Model:** A HuggingFace `sentence-transformers` model (e.g., a multilingual MiniLM-class model) chosen for a balance of quality, speed, and self-hostability — important because embeddings are computed per-chunk at scale and per-query on every question, so cost/latency compounds quickly with a heavier model.
- **Consistency requirement:** the embedding model is pinned by name/version in configuration. Changing it requires **re-embedding all existing chunks** — this is a documented, deliberate migration operation, not a silent config flip, because old and new embeddings are not comparable in the same vector space.
- **Local vs. hosted:** the embedding model can run locally (no per-call cost, but uses backend compute) or via a hosted HuggingFace Inference Endpoint (offloads compute, adds network latency + cost). The provider abstraction (Section 2) makes this a configuration choice.

---

## 6. Vector Search

| Aspect | Development (ChromaDB) | Production (Qdrant) |
|---|---|---|
| Deployment | Embedded/local, zero extra infra | Managed cloud service or self-hosted |
| Multi-tenancy (per-student isolation) | Collection-per-user or metadata filter | Payload filter on `user_id` (preferred — avoids unbounded collection count) |
| Scaling | Not designed for production scale | Horizontally scalable, production-grade |
| Why the switch | Fast local iteration during development | Production reliability, scaling, and operational tooling |

**Per-student isolation strategy:** rather than creating one vector-store collection per user (which becomes unwieldy at scale — thousands of small collections), every chunk is stored with a `user_id` payload/metadata field, and every query applies a `user_id` filter alongside the similarity search. This keeps a single collection per environment while guaranteeing students never retrieve each other's content (privacy requirement, extends SEC-004).

**Abstraction:** Both backends are accessed exclusively through a `VectorStoreRepository` interface (`upsert(chunks)`, `search(query_embedding, user_id, top_k, filters)`, `delete(document_id)`). Application/agent code never imports `chromadb` or `qdrant-client` directly.

---

## 7. Prompt Templates

Each agent owns a versioned prompt template stored in `ai/prompts/`. Example structure for the RAG Agent:

```python
RAG_SYSTEM_PROMPT = """You are a study assistant helping an A/L student.
Answer ONLY using the provided context from the student's own uploaded notes.
If the context does not contain enough information to answer confidently,
say so explicitly rather than guessing. Keep answers clear and exam-relevant
for an Advanced Level student.

Context:
{context}
"""

RAG_USER_PROMPT = "{question}"
```

**Design rules applied to every prompt template in the system:**

1. **Explicit instruction to admit uncertainty** rather than guess — reinforces AI-005 at the prompt layer as a second line of defense behind the confidence-threshold branch.
2. **Explicit audience calibration** ("for an Advanced Level student") in every tutoring/explanation prompt, so answers default to the right depth without per-request tuning.
3. **No prompt concatenates raw, unsanitized user input directly into system-level instructions** — user content is always placed in a clearly delimited "Context"/"Question" section to reduce prompt-injection risk from uploaded document content (a malicious PDF could otherwise attempt to override instructions).
4. **Structured output prompts (Quiz Agent, Planner Agent) explicitly specify the JSON schema** and are paired with a LangChain output parser that validates the response — a malformed response triggers a retry, not a silent pass-through of broken JSON to the frontend.

---

## 8. Memory

| Memory Type | Scope | Mechanism |
|---|---|---|
| Conversational memory | Single chat session | LangGraph checkpointed state + `chat_messages` table as durable history; last N messages re-hydrated into context per turn |
| Long-term student profile | Cross-session | Derived from PostgreSQL (study plans, quiz history, weak areas) — fetched fresh per request, not stored as an LLM-managed memory blob |
| Study room shared memory | Multi-user session | `room_messages` history, scoped to the room, visible to the AI assistant when invoked inside that room |

**Why long-term memory is database-derived rather than LLM-summarized "memory":** weak areas, progress stats, and history are precise, auditable, numeric facts (AI-007 requires explainable scoring). Letting an LLM "remember" and re-summarize these facts over time risks drift and hallucinated history. The database is the durable, ground-truth memory; the LLM is handed a fresh, accurate summary of it on each relevant request.

**Context window management:** conversational memory is truncated/windowed (most recent N messages, or a token budget) rather than growing unbounded, to control both cost and the risk of the model losing focus on the current question in a very long chat session.

---

## 9. Agents

Implemented as LangGraph nodes; each is a focused function with a single clear responsibility, a defined input/output contract against `GraphState`, and its own prompt template.

```mermaid
flowchart TB
    SUP[Supervisor Agent]
    TUT[Tutor Agent]
    RAGA[RAG Agent]
    PLN[Planner Agent]
    QZ[Quiz Agent]
    REC[Recommendation Agent]
    PRG[Progress Analysis Agent]
    MOT[Motivation Agent]

    SUP --> TUT
    SUP --> RAGA
    SUP --> PLN
    SUP --> QZ
    SUP --> REC
    SUP --> PRG
    SUP --> MOT
    REC -.depends on.-> PRG
```

---

## 10. Agent Responsibilities

| Agent | Input | Output | Model Tier | Notes |
|---|---|---|---|---|
| **Supervisor** | Raw user message + session context | Intent label + routing decision | Cheap/fast (classification) | Owns AI-001; also aggregates and formats the final response envelope |
| **Tutor** | Subject question, no document context | Free-text explanation | Mid-tier | FR-041/042; calibrated to A/L difficulty level |
| **RAG** | Question + retrieved chunks | Grounded answer + sources, or "insufficient information" | Mid/strong tier | Owns AI-002, AI-005 |
| **Planner** | Subjects, exam date, available hours, existing task history | Structured task list / plan adjustment | Strong tier (structured reasoning) | FR-010, FR-014 |
| **Quiz** | Document content or topic syllabus reference | Structured quiz JSON (questions, options, answers, explanations) | Strong tier (structured output reliability matters most here) | Owns AI-006 |
| **Recommendation** | Weak areas (from Progress agent) + exam proximity | Ranked revision plan / study method suggestion | Mid tier | FR-070/071 |
| **Progress Analysis** | Quiz attempts, task completion history | Weak-area scores (deterministic formula, not LLM judgment) | **No LLM call** — pure computation | Owns AI-007: explainability requires a documented formula, not a model's opinion |
| **Motivation** | Activity/streak data | Short motivational message | Cheap/fast | FR-090; low-stakes, so cheapest tier is appropriate |

> **Why Progress Analysis uses no LLM call at all:** weak-area detection feeds directly into Recommendation and the student-facing dashboard. A scoring formula (e.g., weighted recent-quiz-accuracy per topic, decayed over time) is fully deterministic, unit-testable, and explainable to the student ("you're at 38% on this topic because of your last 3 quiz attempts") — properties an LLM-generated judgment cannot reliably guarantee. This is a deliberate accuracy/trust trade-off, not an oversight.

---

## 11. Agent Communication

- All inter-agent communication happens through the **shared `GraphState`**, not direct function calls between agent modules — agents are decoupled and individually testable by constructing a state object and asserting on the output state.
- The **Supervisor never executes business logic itself** — it only classifies intent and delegates, then formats the final envelope returned to the API layer. This keeps routing logic and task logic cleanly separated.
- **Recommendation Agent depends on Progress Analysis Agent's output**, not on raw database queries — enforced by having the graph execute Progress Analysis as an upstream node whenever Recommendation is invoked standalone, ensuring the two are never out of sync.

---

## 12. Workflow

End-to-end request lifecycle (mirrors the LangGraph state diagram in `SOFTWARE_ARCHITECTURE.md` §7, expanded with implementation detail):

1. **API layer** receives the request, loads minimal context (user ID, optionally `document_id`/`chat_id`), and invokes the graph with an initial `GraphState`.
2. **ClassifyIntent node** (Supervisor) — a fast/cheap LLM call (or, where patterns are unambiguous, simple rule-based classification, e.g., a request to `/quizzes` doesn't need LLM-based intent classification at all — the route already tells you the intent) determines which specialist node to invoke.
3. **Specialist node executes**, reading whatever state/database context it needs.
4. **(RAG only) Confidence branch** — explicit conditional edge.
5. **FormatResponse node** — shapes the final API-facing payload (consistent envelope: `content`, `agent_used`, `sources`, etc.), regardless of which specialist produced it.
6. **Persistence** — the API layer persists the exchange (chat message, quiz, plan, etc.) after the graph returns, keeping the graph itself free of direct database writes where reasonable (testability) — though some flows (e.g., Quiz Agent's generated questions) do persist directly via the service layer for efficiency, documented per-agent.
7. **Response returned** to the frontend, streamed where supported.

---

## 13. Failure Handling

| Failure Mode | Handling |
|---|---|
| LLM API timeout | Retry with exponential backoff (max 2 retries) at the LLM Gateway level; on exhaustion, graph transitions to an `ErrorNode` returning a structured `422 AI_GENERATION_FAILED` |
| LLM returns malformed structured output (Quiz/Planner) | Output parser validation fails → one automatic retry with an error-correction prompt appended → if still invalid, fail with `422` rather than passing broken JSON downstream |
| Vector store unavailable | RAG Agent fails closed — returns "insufficient information" rather than silently skipping retrieval and answering from general knowledge (a vector-store outage must never look like a confident grounded answer) |
| Embedding model unavailable | Document ingestion job marked `failed`; document status surfaced to the student in `GET /documents/{id}`; ingestion automatically retried on a backoff schedule |
| Rate limit exceeded (student or platform-wide) | `429` returned immediately by the LLM Gateway before any provider call is made, to avoid wasting quota on requests that will be throttled anyway |
| Partial graph failure (one node fails mid-flow) | LangGraph checkpointing allows resuming from the last successful node rather than restarting the entire flow, where the node is idempotent (e.g., re-running FormatResponse after a transient formatting bug, without re-calling the LLM) |
| Ambiguous intent classification | Supervisor has a default fallback route to the Tutor Agent (safest, most general) rather than returning an error for ambiguous input |

All failures are logged with the agent name, input summary (PII-redacted where applicable), and failure reason (NFR-007), feeding a quality-monitoring dashboard reviewed periodically to catch systematic issues (e.g., one document type consistently failing OCR).

---

## 14. Cost Control Strategy

| Mechanism | Detail |
|---|---|
| Model tiering | Cheap/fast model for classification and motivation messages; stronger model reserved for generation, quiz creation, and planning where quality matters most |
| Response caching | Identical or near-duplicate requests (e.g., regenerating a summary for an unchanged document) served from a Redis cache with a TTL, bypassing the LLM entirely |
| Rate limiting | Per-user and per-endpoint limits enforced at the gateway (AI-008), preventing both abuse and runaway cost from a single user |
| Context window discipline | Conversational memory windowing (Section 8) and chunk-count limits (top-k=5 default) keep per-request token usage bounded and predictable |
| Batch-friendly embedding | Document ingestion embeds chunks in batches rather than one API call per chunk, reducing per-call overhead |

---

## 15. Future Improvements

| Improvement | Motivation |
|---|---|
| Hybrid search (keyword + vector) | Pure vector search can miss exact terminology matches (e.g., specific enzyme names); combining with keyword/BM25 search improves recall for technical A/L content |
| Re-ranking retrieved chunks with a lightweight cross-encoder | Improves precision of the top-k chunks actually sent to the LLM, beyond raw embedding similarity |
| Per-agent evaluation harness | Automated regression tests (golden Q&A pairs) run against each agent on every deploy, catching prompt-change regressions before students see them |
| Streaming structured output for Quiz/Planner agents | Currently structured-output generation is non-streamed (must validate the full JSON); future LangChain/LangGraph tooling may allow incremental validation |
| Fine-tuned or distilled small model for classification | Once usage data exists, the Supervisor's intent classification could move from a general LLM call to a small fine-tuned classifier — cheaper and faster at scale |
| Multi-stream prompt specialization | When Mathematics/Commerce/Arts streams are added (FUT-001), agent prompts may need stream-aware calibration (e.g., Maths tutoring benefits from step-by-step worked-example formatting differently than Biology explanations) |
