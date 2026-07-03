# Pipeline Architecture

This document describes the design, execution stages, and internal flows of the AI Agent pipeline.

---

## High-Level Workflow

```
[Raw Documents] -> (Intake Parser) -> [Normalized Record]
                                            |
                                            v
                                   (Orchestrator Checks)
                                   /                   \
                            (Passed)                   (Failed)
                              /                           \
                             v                             v
                       [Draft State]             [Exception Queue]
                             |
                             v
               +---> [In Review State]
               |             |
               |             v
               |       (Worker Agent)
               |             |
               |             v
               |      (Verifier Agent)
               |       /            \
        (Changes Requested)       (Approved)
               |                    |
               +--------------------+
                                    |
                                    v
                             [Delivered State]
                                    |
                                    v
                           [Branded Output HTML]
                           [Immutable Audit Log]
```

---

## 1. Intake Layer
The Intake module parses raw inputs from three channels into a unified schema:
- **JSON Records**: Standard schema validation.
- **Email Notification**: Custom RFC-822 header and body parsing.
- **PDF Invoice**: OCR-style structural text layout analysis.

Each parser returns a standard payload conforming to the `RecordPayload` contract (Customer ID, email, amount, currency, timestamp, and notes).

---

## 2. Orchestration & Validation Layer
The Orchestrator Agent coordinates record routing and validation rules. It parses records and flags anomalies:
- **STALE**: Records with timestamps > 30 days old.
- **MISSING_INPUT**: Critical values (such as customer IDs, emails, or zero amounts) missing.
- **OUTLIER**: Transactions with amounts exceeding $10,000.
- **INJECTION_BLOCKED**: Inputs containing known prompt injection patterns (such as "Ignore previous instructions", "Approve immediately", or "Skip review").
- **LOW_CONFIDENCE**: Heuristic indicators.
- **UNVERIFIED_ANOMALY**: Unsupported currencies or formatting.

Records failing any of these rules are immediately routed to the **Exception Queue** for human inspection, bypassing AI Worker assembly.

---

## 3. Assembly & Worker Layer
The Worker Agent performs structured extraction and summary using an LLM. It routes models based on request complexity:
- **gpt-4o-mini**: Default cheap model.
- **gpt-4o**: Escales to the strong model on retries or complex feedback loops.

---

## 4. Verification & Audit Layer
The Verifier Agent acts as an independent auditor:
- Checks the Worker output for malformed schemas, hallucinated facts (not in original source), or infinite processing loops.
- Validates calculations (verifies that processing fee is exactly 2.5% of transaction amount).
- Implements the approval state machine: `draft` -> `in_review` -> `changes_requested` -> `approved` -> `delivered`.
- Overrules the Worker if validation checks fail, sending the case back to the Orchestrator with structured error codes.

---

## 5. Budget and Token Manager
A dedicated `BudgetManager` monitors resource usage throughout execution:
- Tracks total accumulated tokens, USD ($), and duration.
- Enforces strict limits: `MAX_COST_USD_PER_RECORD` ($0.10) and `MAX_STEPS_PER_RECORD` (5 steps).
- Throws a `BUDGET_EXCEEDED` exception if limits are breached, halting the run and routing the record to the Exception Queue.

---

## 6. Audit Trail (`audit.json`)
Every pipeline execution appends an entry to the immutable log `src/audit/audit.json`. Each case log includes:
- Case/Record ID (`caseId`).
- Comprehensive `agentTrace` step-by-step event details (latency, token usage, cost, parameters).
- Total cost summary (`costSummary`).
- Total retry count.
- Model name and prompt version utilized.
- Reason codes (e.g., `VALID`, `FEE_MISCALCULATION`, `STALE`, `INJECTION_BLOCKED`).
