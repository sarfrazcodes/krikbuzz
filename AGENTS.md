# Krikbuzz Live repository rules

- Follow the official hackathon contract, then the current phase request. Keep later phases in docs/ROADMAP.md until requested. Do not return fake API successes.
- Use Node 24, the pinned pnpm workspace, strict TypeScript, Express and native ws. Keep root configuration shared. Commit pnpm-lock.yaml with dependency edits.
- Keep cricket rules pure in packages/cricket-engine. No framework imports or implicit time or randomness. Use legal-ball integers and derive display overs.
- Keep wire types and validation together in packages/shared. apps/api owns orchestration, access checks, time and I/O. No database or secret imports in web. Keep fixture state in apps/web/src/preview and clearly label it.
- PostgreSQL is authoritative. Append deliveries in a transaction using the channel cursor, including across game rotations. Never reset demo seq. Preserve SQL triggers, foreign keys and settlement guards. Redis is replaceable. No LLM calls in the delivery transaction.
- Keep migrations additive after deployment. Review generated SQL. Never commit .env, tokens or credentials. Use the README for setup and shutdown.
- Run pnpm db:generate, pnpm db:migrate and pnpm db:seed on the development database. Run pnpm format, pnpm lint, pnpm typecheck, pnpm test, pnpm build and pnpm test:e2e before handing off relevant changes. Report blocked checks accurately.
- Add tests for changed invariants and API responses. Inspect the seven Playwright sizes after layout changes. Respect keyboard focus, safe areas, reduced motion and replay. Never delay state changes for visual effects.

## Phase handoff

- Maintain [the matrix](docs/evaluation/requirements-matrix.md), evidence index, roadmap and known limitations every phase. Map work to official categories and cite executed checks. Never infer a verified result from code, invent evidence or claim marks.
- Keep documentation with behavior. Update OpenAPI, event contracts, architecture records and ADRs when decisions change. Verify links, diagrams and commands with pnpm docs:check and actual runs. Preserve public API compatibility and the original preview boundary.
- Keep previous migrations unchanged. Use the isolated pnpm test runner for mutation tests. For scheduler changes run pnpm build and pnpm test:workers. Never fault-inject a production or user channel.
- Write meaningful incremental commits. Exclude secrets, dumps, binaries and generated logs. Stage only intended files. Document remaining verification risks.
