# syntax=docker/dockerfile:1
# Based on LiveKit's Python (uv) template: https://docs.livekit.io/deploy/agents/builds/
# Python 3.12 matches the version the agent is tested on (agent/.python-version).
ARG PYTHON_VERSION=3.12
FROM ghcr.io/astral-sh/uv:python${PYTHON_VERSION}-bookworm-slim AS base

# Do not buffer logs, so a crash still leaves a trace.
ENV PYTHONUNBUFFERED=1
# Compile to bytecode at install time to shorten cold starts.
ENV UV_COMPILE_BYTECODE=1

# --- Build stage: install dependencies ---
FROM base AS build
RUN apt-get update && apt-get install -y \
    gcc \
    g++ \
    python3-dev \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY pyproject.toml uv.lock ./
# --locked: exactly the versions in uv.lock. --no-dev: leave out pytest.
RUN uv sync --locked --no-dev
COPY . .

# --- Production stage: no build tools, not root ---
FROM base
ARG UID=10001
RUN adduser \
    --disabled-password \
    --gecos "" \
    --home "/app" \
    --shell "/sbin/nologin" \
    --uid "${UID}" \
    appuser

WORKDIR /app
COPY --from=build --chown=appuser:appuser /app /app
USER appuser

# No secrets here. LiveKit Cloud injects LIVEKIT_URL/KEY/SECRET, and the secrets you set
# (DATABASE_URL, OPENROUTER_API_KEY, LLM_*) arrive as environment variables at runtime.
CMD ["uv", "run", "--no-dev", "python", "src/worker.py", "start"]
