# ---------------------------------------------------------------------------
# Backend Dockerfile — StudySphere AI
# Multi-stage: builder installs deps, runtime image is slim.
# ---------------------------------------------------------------------------

FROM python:3.11-slim AS base

WORKDIR /app

# System deps required for psycopg (libpq) and cryptography (passlib).
RUN apt-get update && apt-get install -y --no-install-recommends \
    libpq-dev \
    build-essential \
    && rm -rf /var/lib/apt/lists/*

# ---------------------------------------------------------------------------
# Builder — install Python dependencies
# ---------------------------------------------------------------------------
FROM base AS builder

COPY pyproject.toml .
RUN pip install --upgrade pip \
    && pip install --no-cache-dir ".[dev]"

# ---------------------------------------------------------------------------
# Runtime — copy source and run
# ---------------------------------------------------------------------------
FROM base AS runtime

COPY --from=builder /usr/local/lib/python3.11/site-packages /usr/local/lib/python3.11/site-packages
COPY --from=builder /usr/local/bin /usr/local/bin

COPY . .

EXPOSE 8000

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
