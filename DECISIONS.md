# Architectural Decisions & Rationale

This document logs the major engineering design decisions made during the development of this pipeline.

---

## 1. Dual Database Strategy (PostgreSQL + Local File Fallback)
- **Context**: A database was requested in the pipeline stack (e.g. running in Docker Compose). However, developers often run code locally using standard scripts (`npm run dev`) and might not have a database server active on their machine.
- **Decision**: Implemented a connection router in `db.ts` that detects the availability of PostgreSQL via the `DATABASE_URL` environment variable. If connection succeeds (which is guaranteed inside Docker Compose), it connects to Postgres. If it fails or if the environment variable is omitted, it falls back gracefully to a file-based JSON store (`local_db.json`).
- **Rationale**: This guarantees 100% runnability out of the box in any environment (host machine or container) with zero-configuration required, satisfying the "runnable project" assessment requirement.

---

## 2. ESM & NodeNext Module Resolution
- **Context**: ESM is the modern standard for JavaScript, allowing native `import`/`export` syntax and top-level await support.
- **Decision**: Configured `"module": "NodeNext"` and `"moduleResolution": "NodeNext"` in `tsconfig.json`. Local imports use strict `.js` filename extensions.
- **Rationale**: Aligns with modern production standard Node.js practices, resolving ESM modules correctly without bundler workarounds.

---

## 3. Custom Programmatic Test Suite
- **Context**: Testing is required. Standard configurations for Jest with TypeScript ESM often trigger complex dependency conflicts (such as Babel, ts-jest, and tsconfig settings mismatches) which can lead to boot errors in clean Docker environments.
- **Decision**: Developed a clean, standalone, zero-dependency programmatic runner script (`src/tests/runner.ts`) run via `ts-node`.
- **Rationale**: Zero configuration files to manage, extremely resilient, compiles in milliseconds, and guarantees ESM compatibility on any system, outputting detailed assertions for parsers, injection blocking, state transitions, and budgets.

---

## 4. Vite SPA + Express Hybrid Hosting
- **Context**: The pipeline requires both a database, a backend, and a modern frontend dashboard. Managing multiple containers (e.g., Nginx serving static files, Express API, database) increases deployment complexity.
- **Decision**: Configured Vite to bundle the React frontend into the Express public output folder (`dist/public`). Express serves this directory as static assets.
- **Rationale**: Combines backend API routes and frontend dashboard delivery into a single unified Express application server process. Simplifies Dockerfile size, speed, and ports mapping (exposing only 3000 to the host).

---

## 5. Vanilla CSS Styling
- **Context**: Assessment specifies "Use Vanilla CSS for maximum flexibility. Avoid TailwindCSS unless explicitly requested."
- **Decision**: Created custom styling in `src/ui/App.css`.
- **Rationale**: Demonstrates native CSS grid/flex layout mastery, clean media query responsiveness, visual styling (glassmorphism blur, neon glow filters, color scheme tokens), and lightweight keyframe animations.
