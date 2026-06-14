# Decisions

## Stack ADR

**Runtime:** Node.js with TypeScript. TypeScript gives us type safety across the full stack without a compile step in development (ts-node serves directly).

**HTTP framework:** Fastify v5. Chosen over Express for its schema-first design, built-in serialization, plugin system, and `app.inject()` API that lets integration tests fire real HTTP without a network socket. The `buildApp({ dbPath })` factory keeps the server and listen lifecycle separate so tests instantiate the app with `:memory:` and prod uses a file path.

**Database:** SQLite via `better-sqlite3`. Synchronous API fits Fastify's async model without extra wiring, zero infrastructure to run locally, and the same file works as an artifact for the demo sandbox. The DB path is injected at construction so tests run in-memory with no cleanup burden.

**Test runner:** Vitest. Native TypeScript + ESM support, no transform config, and compatible with the inject pattern — `app.inject()` returns a promise that Vitest awaits cleanly. One test file per slice under `test/integration/`.

**No separate frontend build step at T1.** The UI layer will be server-rendered HTML (via route handlers returning HTML strings or a lightweight template helper). This avoids a bundler at the prototype stage; a SPA can be added later if the client requests it.
