# Proposed AWS production architecture

> **Status: Prepared, not provisioned or deployed.** No AWS resources have been created, purchased, or deployed in Phase 3.

Because no custom domain is owned for this project, the design uses CloudFront's default `https://<dist>.cloudfront.net` domain and managed TLS certificate with same-origin path routing.

## Architecture diagram

```mermaid
flowchart LR
  User[Browser / WS client] -->|HTTPS / WSS| CF[CloudFront default domain]
  CF -->|"Default and /assets/*"| S3[(Private S3 bucket via OAC)]
  CF -->|"/api/* (no cache)"| VPCO[CloudFront VPC Origin]
  CF -->|"/ws (no cache, upgrade headers)"| VPCO
  VPCO -->|SG-restricted HTTP:80| Nginx[Nginx reverse proxy on private EC2]
  Nginx -->|127.0.0.1:4000| Node[Express + ws + Scheduler + Publisher]
  Node -->|TLS private subnet| RDS[(Amazon RDS PostgreSQL)]
  Node -->|127.0.0.1:6379| Redis[(Redis on EC2 initially)]
  Node --> CW[CloudWatch Logs & Metrics]
```

## Same-origin routing

| Path pattern | Origin / Behavior                                                     | Cache policy                                          |
| ------------ | --------------------------------------------------------------------- | ----------------------------------------------------- |
| `/`          | Private S3 bucket via Origin Access Control (OAC) + `spa.js`          | Optimized static caching                              |
| `/assets/*`  | Private S3 bucket via OAC (hashed Vite bundles)                       | Immutable long TTL                                    |
| `/api/*`     | EC2 VPC Origin -> Nginx -> `127.0.0.1:4000`                           | Caching disabled, all query/headers forwarded         |
| `/ws`        | EC2 VPC Origin -> Nginx -> `127.0.0.1:4000` (with `matchId`, `since`) | Caching disabled, WebSocket handshake and all queries |

SPA deep-link rewriting uses [deployment/aws/spa.js](../../deployment/aws/spa.js) (CloudFront Functions runtime 2.0, viewer-request on the **default S3 behavior only**). It rewrites only `/`, `/matches/demo`, `/matches/external/:id`, `/history`, and `/history/:gameId` to `/index.html`, ensuring API errors and missing assets never turn into HTML.

## CloudFront configuration checks

- Use the S3 REST origin, block public access and sign every request with [origin access control](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-restricting-access-to-s3.html). Allow only the CloudFront service principal to read objects with the distribution ARN as the source condition. Keep missing paths and API errors out of any global SPA error rewrite.
- Require HTTPS for dynamic requests. Set both dynamic behaviors to CachingDisabled and forward all viewer query strings. Use an origin request policy forwarding all viewer headers except Host, including the [WebSocket handshake fields](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/distribution-working-with.websockets.html) such as `Sec-WebSocket-Key`, `Sec-WebSocket-Version`, `Sec-WebSocket-Protocol` and `Sec-WebSocket-Extensions`. Use HTTP/1.1 to Nginx. Check for a 101 response with a nonzero cursor and confirm the first ball is the next sequence.
- AWS supports [WebSockets through VPC origins](https://aws.amazon.com/about-aws/whats-new/2026/05/amazon-cloudfront-websockets-vpc-origins/). Check [regional and subnet prerequisites](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-vpc-origins.html). Plan outbound HTTPS for the optional cricket provider and service endpoints or NAT for secrets and logging. Keep the EC2 instance private.
- The local documentation checker tests the SPA function with positive and negative paths. On the target host, install the Nginx include inside the HTTP context, remove any conflicting default listener, run `nginx -t` and smoke-test the upgrade, nested routes and JSON errors. This host has no Nginx executable.

## Origin transport and access control

- Do **not** assume a public EC2 DNS hostname provides a valid TLS certificate.
- Place EC2 in a private subnet behind a **CloudFront VPC Origin** (or restrict ingress strictly to the CloudFront managed prefix list / VPC origin service security group). Only port `80` from the CloudFront VPC origin security group should reach Nginx; block all direct public internet access to ports `80`, `4000`, `5432`, and `6379`.
- The proposed initial private HTTP hop is unencrypted. It is scoped to public read-only data. Before sending credentials or tokens, require HTTPS to the origin with a trusted certificate matching the origin name and validate the [CloudFront TLS requirements](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/using-https-cloudfront-to-custom-origin.html).
- Nginx configuration in [deployment/aws/nginx.conf](../../deployment/aws/nginx.conf) handles `Upgrade` / `Connection` mapping, disables buffering and caching, sets `Cache-Control: no-store`, sets `proxy_read_timeout 180s` and `proxy_send_timeout 180s` on `= /ws` (well above the `15 s` heartbeat), forwards `X-Forwarded-Proto: https` and `X-Forwarded-For`, and returns `404` for `/`.

## Frontend origin configuration

Leave `VITE_API_ORIGIN` empty in production builds so [frontend/src/lib/stream.ts](../../frontend/src/lib/stream.ts) derives API requests from `location.origin` and upgrades WebSockets automatically to `wss://` on `https://` pages (or `ws://` locally on `http://`).

## Environment and secrets guidance

- Store `DATABASE_URL`, `REDIS_URL`, `CRICKET_API_KEY`, and future auth secrets in AWS Systems Manager Parameter Store (`SecureString`) or AWS Secrets Manager.
- Inject runtime variables via an instance-restricted `systemd` environment file (`0600`) fetched by an IAM instance role — never commit `.env` or bake secrets into AMIs or frontend bundles.
- Configure `WEB_ORIGIN=https://<distribution-id>.cloudfront.net`.
- Enable RDS encryption at rest, automated backups, and `sslmode=require` (with RDS CA bundle) in `DATABASE_URL`.
- Bind Redis strictly to `127.0.0.1` while co-located on EC2; move to ElastiCache when scaling beyond one EC2 instance.

## Deployment, migrations and graceful restarts

1. Build workspace: `pnpm install --frozen-lockfile && pnpm db:generate && pnpm build`.
2. Run additive migrations once **before** switching traffic: `pnpm db:migrate` (and `pnpm db:seed` on a fresh database only). Never run `prisma db push`.
3. Upload `frontend/dist` to the private S3 bucket (long `Cache-Control` for `assets/*`, short/revalidating for `index.html`) and invalidate `/index.html`.
4. Reload backend via `systemd` (`SIGTERM`); Express stops accepting new HTTP/WS connections, sends WS close `1001`, waits for active delivery ticks and outbox dispatch to drain (up to `10 s`), then exits cleanly. Clients reconnect automatically with exponential backoff and their last `seq`.
5. Monitor `/api/health` (liveness), `/api/ready` (PostgreSQL + Redis), CloudWatch logs (Pino JSON: `outboxBacklog`, `driftMs`, `WS joined`/`WS left`, `Slow consumer`, `Outbox publish failed`), EC2 memory/CPU, and RDS connections/storage.

GitHub Actions automated deployment is planned in a later phase.
