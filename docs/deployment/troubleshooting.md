# Troubleshooting

Run `pnpm run doctor` first to verify Node 24, Chromium, `.env` validity, Redis `PING`, PostgreSQL migrations/seed, and Docker or `REDIS_SERVER_BIN`.

| Symptom                                               | Likely cause                                                          | Resolution                                                                                             |
| ----------------------------------------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `FAIL Isolated WS tests · Docker or REDIS_SERVER_BIN` | Docker daemon unavailable and `REDIS_SERVER_BIN` unset                | Start Docker or pass `REDIS_SERVER_BIN=$(command -v redis-server)`                                     |
| `GET /api/ready` returns `503 unavailable`            | PostgreSQL or Redis unreachable                                       | Check `DATABASE_URL` / `REDIS_URL`, run `pnpm infra:up`, or verify local service ports                 |
| Database auth failure after changing `.env`           | Existing Docker volume initialized with an older password             | Restore matching password or recreate the disposable local Compose volume                              |
| `WS` rejected with HTTP `400`                         | Invalid `matchId`, malformed/repeated `since`, or `since > lastSeq`   | Use `ws://host/ws?matchId=demo&since=<lastSeq>` where `since` is an unsigned safe integer <= `lastSeq` |
| `WS` closed with `1013`                               | Client fell behind `WS_BUFFER_BYTES` (default `262144` bytes)         | Reconnect using last applied `seq`, or refresh `/api/matches/demo/centre`                              |
| `WS` closed with `1011`                               | Replay continuity check or outbox read failed                         | Fetch `/api/matches/demo/centre` and reconnect from snapshot `lastSeq`                                 |
| `Schedule unavailable` on `/`                         | `CRICKET_API_KEY` empty (disabled), quota exhausted, or provider down | Expected without a key; simulator stays live. With a key, wait for cooldown or check logs              |
| Nginx drops WebSockets or returns `404` on `/ws`      | Missing `Upgrade`/`Connection` headers or wrong `location` block      | Use [infra/aws/nginx.conf](../../infra/aws/nginx.conf) with `proxy_http_version 1.1`                   |
| Deep links (`/history/:id`) return `404` on S3        | Missing SPA rewrite on CloudFront                                     | Attach [infra/aws/spa.js](../../infra/aws/spa.js) to default S3 behavior only                          |
| `pnpm test` refuses database                          | `DATABASE_URL` / `TEST_DATABASE_URL` does not end in `_test`          | Let runner create `krikbuzz_test` locally or supply a dedicated `*_test` database                      |
| Playwright browser missing                            | Chromium not installed                                                | Run `pnpm exec playwright install chromium`                                                            |
| Port `4000` or `5173` already in use                  | Previous dev server still running                                     | Stop the existing process before starting another dev server                                           |

See [local setup](local-setup.md) and [AWS architecture](aws-architecture.md).
