# AI Full-Stack Agentic Automation Pipeline

A production-ready, clean-architecture automation pipeline that integrates **Intake, Orchestration, Worker Assembly, Verification, and Delivery** using cooperative AI agents.

---

## Architecture Overview
This system utilizes a clean-architecture design separated into specialized modules:
- **Intake**: Parses incoming JSON, raw email text, and PDF invoices into a standardized record.
- **Orchestrator Agent**: Handles validation rules (STALE, MISSING_INPUT, OUTLIER, INJECTION_BLOCKED, LOW_CONFIDENCE, UNVERIFIED_ANOMALY), state transitions, retries, and budgets.
- **Worker Agent**: Performs extraction and structured analysis using an LLM.
- **Verifier Agent**: Audits the Worker output for hallucination, malformed data, loops, or calculation errors, and manages the approval state machine.
- **Delivery**: Generates branded output files and writes immutable audit logs.
- **Audit**: Produces `audit.json` capturing step-by-step traces, costs, token usage, latency, models, and reasoning codes.

---

## Project Structure
```
├── Dockerfile                  # Production Docker configuration
├── docker-compose.yml          # Container orchestration (App + Postgres DB)
├── Makefile                    # Standard shortcut scripts
├── README.md                   # System usage documentation
├── ARCHITECTURE.md             # Detailed pipeline execution design
├── DECISIONS.md                # Engineering decisions registry
├── package.json                # Project dependencies and script runner
├── tsconfig.json               # TypeScript compiler config
├── vite.config.ts              # Vite configuration for building the UI SPA
├── src/
│   ├── index.ts                # Server entry point & automatic demo runner
│   ├── agents/                 # Orchestrator, Worker, Verifier agent classes
│   │   ├── BaseAgent.ts        # Common interfaces & BudgetManager
│   │   ├── OrchestratorAgent.ts
│   │   ├── WorkerAgent.ts
│   │   └── VerifierAgent.ts
│   ├── audit/                  # Audit trail storage (audit.json)
│   ├── database/               # Relational Database access layer (with JSON DB fallback)
│   ├── intake/                 # Structured parsers (JSON, Email, PDF)
│   │   ├── parsers.ts
│   │   └── samples/            # Intake source documents
│   ├── models/                 # TypeScript data contracts & type definitions
│   ├── prompts/                # Versioned prompt templates
│   ├── transcripts/            # Playback recordings for Replay Mode
│   ├── ui/                     # React Vite SPA Dashboard source files
│   │   ├── index.html
│   │   ├── main.tsx
│   │   ├── App.tsx
│   │   └── App.css             # Vanilla CSS UI styling (cyberpunk-ish dark-mode)
│   └── tests/                  # Test suites
│       └── runner.ts           # Programmatic test suite
```

---

## Installation & Getting Started

### Prerequisites
- [Docker](https://www.docker.com/) and [Docker Compose](https://docs.docker.com/compose/)
- [Node.js v18+](https://nodejs.org/) (only if running locally without Docker)

### Running Everything in One Command
To build, migrate the database, serve the dashboard, and automatically execute the 8 demo cases, run:
```bash
docker compose up
```
Once initialized, open your browser and navigate to:
**[http://localhost:3000](http://localhost:3000)**

*(Alternatively, you can run `make up` to start it in detached background mode.)*

### Running Locally (Without Docker)
If you prefer to run it directly on your host machine:
1. Install dependencies:
   ```bash
   npm install
   ```
2. Build the project:
   ```bash
   npm run build
   ```
3. Start the server (will automatically initialize the database and run the demo pipeline using the zero-dependency JSON database):
   ```bash
   npm start
   ```
4. Access the dashboard at **[http://localhost:3000](http://localhost:3000)**.

To execute tests:
```bash
npm test
```

---

## Core Features & System Controls

### 1. Replay vs Real API Mode
- **Replay Transcripts Mode (`REPLAY_LLM=true`)**: The system reads pre-recorded LLM outputs from `src/transcripts/`. Excellent for deterministic testing, offline demoing, and running without incurring costs or needing API keys.
- **Real API Mode (`REPLAY_LLM=false`)**: The system calls live OpenAI API endpoints (using `gpt-4o-mini` and `gpt-4o`). To run in this mode, supply your `OPENAI_API_KEY` in the environment variables (e.g. edit the `docker-compose.yml` or create a `.env` file). If the API key is not supplied, it will fallback to Replay Mode with a console warning.

### 2. Model Router & Escalation
- The Worker defaults to `gpt-4o-mini` (cheap model) for standard extraction tasks.
- If the Verifier rejects the output and triggers a retry, the Orchestrator escalates the request to `gpt-4o` (strong model) for the subsequent attempt to resolve complex calculation or formatting errors.

### 3. Agent Data Contracts
Defined in `src/models/index.ts`. All interactions between agents pass through structured, typed inputs/outputs (e.g. `AgentResult<T>`, `WorkerOutput`, `VerifierOutput`).

### 4. Approval Workflow State Machine
The record transitions through the following states, tracked in the database:
`draft` -> `in_review` -> `changes_requested` (back to Worker) -> `approved` -> `delivered`.
- Outputs can only move to `delivered` once approved by the Verifier.

### 5. Exception Queue
Records failing Orchestrator validations (e.g., a prompt injection attempt like "Ignore previous instructions", transaction values > $10,000, or stale dates) are labeled `exception` and sent to the Exception Queue. You can inspect exceptions and trigger manual reruns from the dashboard.

### 6. Cost & Budget Tracking
The system enforces strict resource limits using a `BudgetManager` class:
- `MAX_COST_USD_PER_RECORD`: Set to $0.10
- `MAX_STEPS_PER_RECORD`: Set to 5 steps
- If a run exceeds these thresholds, it halts immediately, throws a `BUDGET_EXCEEDED` error, and routes the record to the exception queue.

---

## Tradeoffs and Future Improvements

### Tradeoffs
- **Postgres + JSON Fallback**: While standard PostgreSQL is used in the container stack, adding a JSON-file fallback for local development simplifies setup for host-only runs but does not enforce PostgreSQL schema constraints when Postgres is disabled.
- **Mock PDF Parser**: Built a text OCR-style parser inside `parsers.ts` rather than installing native PDF rendering libraries, avoiding node-gyp build failures on clean OS/Docker architectures.

### Future Improvements
- **Semantic Prompt Injection Detection**: Use an embedding similarity model or guardrail classifier instead of text regex.
- **Distributed Exception Handling**: Implement Webhook endpoints to notify human operators when exceptions are tripped.
- **LLM-Based Verifier Feedbacks**: Dynamically write detailed structural feedback messages inside the Verifier prompt to help the Worker pinpoint errors on retry.
