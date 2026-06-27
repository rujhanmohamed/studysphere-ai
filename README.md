# StudySphere AI

> An intelligent, multi-agent AI study companion for Advanced Level students — starting with the Biological Science stream (Biology, Chemistry, Physics) and architected to expand into Mathematics, Commerce, Arts, and Technology streams without rework.

[![Status](https://img.shields.io/badge/status-pre--development-yellow)]()
[![License](https://img.shields.io/badge/license-MIT-blue)]()
[![Docs](https://img.shields.io/badge/docs-in%20progress-orange)]()

---

## Table of Contents

1. [Project Overview](#project-overview)
2. [Why This Project Exists](#why-this-project-exists)
3. [Core Features](#core-features)
4. [Screenshots](#screenshots)
5. [Architecture Overview](#architecture-overview)
6. [Tech Stack](#tech-stack)
7. [Folder Structure](#folder-structure)
8. [Installation](#installation)
9. [Development Setup](#development-setup)
10. [Environment Variables](#environment-variables)
11. [Running Locally](#running-locally)
12. [Deployment Overview](#deployment-overview)
13. [Future Roadmap](#future-roadmap)
14. [Documentation Index](#documentation-index)
15. [Contributing](#contributing)
16. [License](#license)
17. [Credits](#credits)

---

## Project Overview

This platform is **not a chatbot wrapper**. It is a full study-management system with an AI layer woven through every stage of a student's learning journey — planning, content ingestion, tutoring, assessment, progress tracking, and motivation.

**Release 1 scope:** Biological Science stream (Biology, Chemistry, Physics) for Advanced Level (A/L) students.

**Design constraint:** The system is stream-agnostic at the architecture level. Subjects, syllabuses, and stream-specific content are data, not code — so adding Mathematics, Commerce, Arts, or Technology later means adding rows and documents, not rewriting modules. This decision is detailed in [`SOFTWARE_ARCHITECTURE.md`](./SOFTWARE_ARCHITECTURE.md).

## Why This Project Exists

| Problem | How This Platform Helps |
|---|---|
| Students juggle multiple subjects with no unified plan | Personalized, AI-generated study plans with daily tasks |
| Self-study from PDFs/slides is passive | RAG-powered Q&A directly on the student's own uploaded material |
| Students don't know what they don't know | Progress Analysis Agent identifies weak topics from quiz/task data |
| Revision is generic, not adaptive | Recommendation Agent tailors revision strategy per student |
| Studying alone is demotivating | Study Rooms + Motivation Agent + peer discussion |

## Core Features

### 📚 Study Management
- Personalized study plan generation
- Daily/weekly task management
- Progress tracking dashboard

### 📄 Content & RAG
- Upload PDFs, PPTX, DOCX, images, and handwritten notes (OCR pipeline)
- Ask questions about uploaded documents (Retrieval-Augmented Generation)
- AI-generated summaries and explanations

### 🧠 AI Tutoring
- Multi-agent system (Supervisor, Tutor, Planner, RAG, Quiz, Recommendation, Progress, Motivation agents)
- Auto-generated quizzes from content or syllabus topics
- Weak-area detection and targeted revision suggestions

### 👥 Collaboration
- Study Rooms for group discussion
- AI assistant usable inside study rooms (shared context)

### 📊 Insights
- Learning statistics and streaks
- Motivational nudges based on behavior patterns

> Full functional breakdown with requirement IDs lives in [`SRS.md`](./SRS.md).

## Screenshots

> _Placeholder — to be added once the UI is implemented._

| Dashboard | Study Plan | AI Chat / RAG | Study Room |
|---|---|---|---|
| ![dashboard](docs/screenshots/dashboard.png) | ![plan](docs/screenshots/plan.png) | ![chat](docs/screenshots/chat.png) | ![room](docs/screenshots/room.png) |

## Architecture Overview

```mermaid
flowchart LR
    subgraph Client["Frontend (React + TS + Vite)"]
        UI[Web App]
    end

    subgraph Backend["Backend (FastAPI)"]
        API[REST API]
        AUTH[JWT Auth]
        ORM[SQLAlchemy + Alembic]
    end

    subgraph AI["AI Layer (LangChain + LangGraph)"]
        SUP[Supervisor Agent]
        TUT[Tutor Agent]
        PLN[Planner Agent]
        RAGA[RAG Agent]
        QUIZ[Quiz Agent]
        REC[Recommendation Agent]
        PROG[Progress Agent]
        MOT[Motivation Agent]
    end

    subgraph Data["Data Layer"]
        PG[(PostgreSQL)]
        VEC[(Chroma / Qdrant)]
        BLOB[(Object Storage)]
    end

    UI -->|HTTPS/JWT| API
    API --> AUTH
    API --> ORM
    ORM --> PG
    API -->|invoke| SUP
    SUP --> TUT & PLN & RAGA & QUIZ & REC & PROG & MOT
    RAGA --> VEC
    API --> BLOB
```

This is a **monolithic-first, modular** architecture: one FastAPI backend, cleanly separated AI orchestration layer, designed so individual services (e.g., RAG ingestion) can be extracted into microservices later if load demands it. Rationale and trade-offs are documented in [`SOFTWARE_ARCHITECTURE.md`](./SOFTWARE_ARCHITECTURE.md).

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React, TypeScript, Vite, Tailwind CSS, shadcn/ui, React Router, TanStack Query, Axios |
| Backend | FastAPI, SQLAlchemy, Alembic, JWT Auth, PostgreSQL |
| AI Orchestration | LangChain, LangGraph |
| LLM Provider | Google Gemini (provider-abstracted — see note below) |
| Embeddings | HuggingFace (sentence-transformers) |
| Vector DB | ChromaDB (dev) → Qdrant (prod) |
| Deployment | Docker, GitHub Actions, Vercel (frontend), Railway (backend), managed PostgreSQL |

> **Architectural recommendation:** Rather than calling the Gemini SDK directly throughout the codebase, all LLM calls should go through a thin **LLM provider abstraction** (e.g., LangChain's chat model interface already gives you this for free). This means switching providers, A/B testing models, or adding a fallback provider later requires changing a config value, not refactoring eight agents. This is reflected in [`AI_SYSTEM_DESIGN.md`](./AI_SYSTEM_DESIGN.md).

## Folder Structure

```text
studysphere-ai/
├── frontend/                  # React + Vite app
│   ├── src/
│   │   ├── api/                # Axios clients, TanStack Query hooks
│   │   ├── components/
│   │   ├── features/           # Feature-sliced modules (auth, planner, rag, rooms...)
│   │   ├── pages/
│   │   ├── routes/
│   │   ├── store/
│   │   └── lib/
│   ├── public/
│   └── package.json
│
├── backend/                   # FastAPI app
│   ├── app/
│   │   ├── api/v1/             # Route modules per resource
│   │   ├── core/                # Config, security, dependencies
│   │   ├── models/              # SQLAlchemy models
│   │   ├── schemas/             # Pydantic schemas
│   │   ├── services/            # Business logic
│   │   ├── ai/                  # LangChain/LangGraph agents & graphs
│   │   │   ├── agents/
│   │   │   ├── graphs/
│   │   │   ├── prompts/
│   │   │   └── rag/
│   │   ├── db/                  # Session, migrations (Alembic)
│   │   └── main.py
│   ├── alembic/
│   ├── tests/
│   └── pyproject.toml
│
├── docs/                       # This documentation package
│   ├── README.md
│   ├── SRS.md
│   ├── SOFTWARE_ARCHITECTURE.md
│   ├── DATABASE_DESIGN.md
│   ├── API_SPECIFICATION.md
│   ├── AI_SYSTEM_DESIGN.md
│   ├── PROJECT_WORKFLOW.md
│   ├── DEVELOPMENT_GUIDE.md
│   ├── FEATURE_ROADMAP.md
│   └── TASK_CHECKLIST.md
│
├── docker-compose.yml
├── .github/workflows/          # CI/CD pipelines
└── README.md
```

## Installation

### Prerequisites

| Tool | Minimum Version | Notes |
|---|---|---|
| Node.js | 20 LTS | Frontend tooling |
| Python | 3.11+ | Backend & AI |
| PostgreSQL | 15+ | Can run via Docker |
| Docker & Docker Compose | latest | Recommended for local parity with prod |
| Git | latest | |

### Clone

```bash
git clone https://github.com/<your-username>/studysphere-ai.git
cd studysphere-ai
```

## Development Setup

### Backend

```bash
cd backend
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env              # fill in secrets, see Environment Variables
alembic upgrade head
uvicorn app.main:app --reload
```

### Frontend

```bash
cd frontend
npm install
cp .env.example .env.local
npm run dev
```

### Vector Store (Development)

ChromaDB runs embedded/local by default — no extra service required in development. See [`AI_SYSTEM_DESIGN.md`](./AI_SYSTEM_DESIGN.md) for the dev→prod migration path to Qdrant.

## Environment Variables

### Backend (`backend/.env`)

| Variable | Description | Example |
|---|---|---|
| `DATABASE_URL` | PostgreSQL connection string | `postgresql+psycopg://user:pass@localhost:5432/studysphere` |
| `JWT_SECRET_KEY` | Secret for signing JWTs | `change-me-in-production` |
| `JWT_ALGORITHM` | JWT signing algorithm | `HS256` |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | Access token lifetime | `30` |
| `REFRESH_TOKEN_EXPIRE_DAYS` | Refresh token lifetime | `7` |
| `GOOGLE_GEMINI_API_KEY` | LLM provider key | `...` |
| `HUGGINGFACE_API_TOKEN` | Embeddings provider | `...` |
| `VECTOR_DB_PROVIDER` | `chroma` or `qdrant` | `chroma` |
| `QDRANT_URL` | Qdrant endpoint (prod) | `https://...` |
| `QDRANT_API_KEY` | Qdrant API key (prod) | `...` |
| `OBJECT_STORAGE_BUCKET` | File upload storage bucket | `al-platform-uploads` |
| `CORS_ORIGINS` | Allowed frontend origins | `http://localhost:5173` |
| `ENV` | `development` / `production` | `development` |

### Frontend (`frontend/.env.local`)

| Variable | Description | Example |
|---|---|---|
| `VITE_API_BASE_URL` | Backend API base URL | `http://localhost:8000/api/v1` |
| `VITE_ENABLE_STUDY_ROOMS` | Feature flag | `true` |

> ⚠️ Never commit `.env` files. `.env.example` files with placeholder values are committed instead.

## Running Locally

### Option A — Manual

Run backend (`uvicorn`) and frontend (`npm run dev`) in two terminals as shown above. Visit `http://localhost:5173`.

### Option B — Docker Compose (recommended)

```bash
docker compose up --build
```

This brings up: PostgreSQL, backend API, frontend dev server, and (in later phases) Qdrant for local parity testing.

## Deployment Overview

| Component | Platform | Notes |
|---|---|---|
| Frontend | Vercel | Auto-deploy from `main` via GitHub integration |
| Backend | Railway (or Render/Fly.io) | Dockerized FastAPI service |
| Database | Railway/Neon/Supabase Postgres | Managed, automated backups |
| Vector DB | Qdrant Cloud | Replaces ChromaDB in production |
| File Storage | S3-compatible bucket (e.g., Cloudflare R2) | For uploaded documents |
| CI/CD | GitHub Actions | Lint → Test → Build → Deploy |

Full deployment architecture, scaling strategy, and CI/CD pipeline design are in [`SOFTWARE_ARCHITECTURE.md`](./SOFTWARE_ARCHITECTURE.md) and [`PROJECT_WORKFLOW.md`](./PROJECT_WORKFLOW.md).

## Future Roadmap

A condensed view — see [`FEATURE_ROADMAP.md`](./FEATURE_ROADMAP.md) for the full breakdown.

```mermaid
timeline
    title Platform Roadmap
    V1 (MVP) : Auth : Study Plans : Tasks : Uploads : Basic RAG Q&A
    V1.5 : Quizzes : Weak-area detection : Study Rooms
    V2 : Multi-agent orchestration via LangGraph : Recommendation engine : Mobile-responsive PWA
    V3 : Additional streams (Maths, Commerce, Arts, Tech) : Teacher Portal : Parent Portal
    Future : Native mobile app : Offline mode : Voice tutoring
```

## Documentation Index

| Document | Purpose |
|---|---|
| [`SRS.md`](./SRS.md) | IEEE-style requirements specification |
| [`SOFTWARE_ARCHITECTURE.md`](./SOFTWARE_ARCHITECTURE.md) | System design, diagrams, data flow |
| [`DATABASE_DESIGN.md`](./DATABASE_DESIGN.md) | ERD, schema, constraints |
| [`API_SPECIFICATION.md`](./API_SPECIFICATION.md) | Full REST API contract |
| [`AI_SYSTEM_DESIGN.md`](./AI_SYSTEM_DESIGN.md) | LangChain/LangGraph/RAG/agent design |
| [`PROJECT_WORKFLOW.md`](./PROJECT_WORKFLOW.md) | Phased build roadmap |
| [`DEVELOPMENT_GUIDE.md`](./DEVELOPMENT_GUIDE.md) | Step-by-step mentoring guide |
| [`FEATURE_ROADMAP.md`](./FEATURE_ROADMAP.md) | Versioned feature plan |
| [`TASK_CHECKLIST.md`](./TASK_CHECKLIST.md) | Developer checklist |

## Contributing

This is currently a solo-developer project in active design. Once core architecture stabilizes, contribution guidelines (branching strategy, commit conventions, PR templates) will be added here.

## License

MIT License — see `LICENSE` file (to be added).

## Credits

- **Architecture & Documentation:** Generated collaboratively with AI assistance, reviewed and directed by the project owner.
- **AI Frameworks:** LangChain, LangGraph
- **LLM Provider:** Google Gemini
