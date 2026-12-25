# Hackathon submission tracker

- [x] Frozen local installation, environment template, migrations and seeded rosters in [README](../../README.md)
- [x] Root [EVALUATION.md](../../EVALUATION.md), validated [manifest.json](manifest.json), [requirements matrix](requirements-matrix.md) and [evidence index](evidence-index.md)
- [x] [System design](../architecture/system-design.md), [database](../architecture/database-design.md), [WebSocket recovery](../architecture/websocket-recovery.md), [external data](../architecture/external-data.md), [scaling](../architecture/scaling-strategy.md) and [ADRs 001–012](../architecture/adr/README.md)
- [x] [OpenAPI 3.1](../api/openapi.yaml), [HTTP contracts](../api/contracts.md) and [WebSocket event contract](../api/websocket-events.md)
- [x] Native `/ws`, transactional outbox publisher, Redis Pub/Sub multi-instance distribution and live React match centre
- [x] Match discovery homepage (`/`), cached CricAPI adapter (mock-verified), external match page and simulation history (`/history`, `/history/:gameId`)
- [x] Local 50-client / 100-client / dual-hub load tests and recovery tests 1–10 ([load report](../testing/load-test-report.md), [recovery report](../testing/recovery-tests.md))
- [x] Playwright responsive checks across 7 widths with updated [live screenshots](../design/live/home-1440.png)
- [x] AWS architecture configs ([nginx.conf](../../deployment/aws/nginx.conf), [spa.js](../../deployment/aws/spa.js)) and [deployment guide](../deployment/aws-architecture.md) prepared
- [ ] Live `CRICKET_API_KEY` verification against CricketData.org
- [ ] Docker Compose runtime and hosted GitHub Actions CI run
- [ ] Auth, admin authorization, prediction locking, settlement, chat, moderation and grounded AI (Phases 4–7)
- [ ] Bonus wicket push, offline PWA scorecard, voice Ask and innings summaries (Phase 8)
- [ ] Provision AWS infrastructure, configure secrets, run deployed 50-client benchmark and confirm submission links/deadlines (Phase 9)
