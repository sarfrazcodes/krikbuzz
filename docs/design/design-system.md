# Design system and screenshots

Lead with the chase and legal balls remaining. Keep the dark sports broadcast palette, stadium backdrop, local SVG mark (moving ball and stitched seam), and flag-icons country flags. Avoid third-party team logos, decorative glassmorphism, purple gradients, or emoji icons.

## Tokens

Theme and responsive custom properties live in [style.css](../../frontend/src/styles/style.css) and [sports.css](../../frontend/src/styles/sports.css).

| Token                | Value and use                                                                                    |
| -------------------- | ------------------------------------------------------------------------------------------------ |
| ink, surface, raised | `#090D0B` canvas, `#101612` shared sections, `#171E19` table details                             |
| paper, muted         | `#F4F6F2` primary, `#A2AEA6` secondary                                                           |
| accent               | `#C5F467` chase, navigation, active filters, CTA and strike indicator                            |
| wicket, four, six    | `#FF6565`, `#67D5FF`, `#D4FF72` with text labels                                                 |
| type                 | Locally bundled Geist with tabular figures; Barlow Condensed 700 for 38–84 px scores and choices |
| space and radius     | Tailwind 4 px scale, adaptive 10–24 px gutters, 8 px controls and 13 px panels                   |

## Motion and accessibility

- Rolling score digits (`250 ms`), delivery chips (`200 ms`), strike/navigation transitions (`220 ms`), shared `layoutId` indicators across header links, date range, status filters, match view tabs, and broadcast banner.
- Non-interactive `1.15 s` overlay for live `4`, `6`, and `W` only. Frames marked `replay: true` and `prefers-reduced-motion: reduce` disable rolling digits and celebrations.
- Semantic HTML (`<nav aria-label="...">`, `role="group"`, `role="status"`, `role="alert"`, single `<h1>` per route), keyboard focus rings (`:focus-visible`), `env(safe-area-inset-*)` padding, and non-breaking spaces tying the striker bat icon to the batter's name at `320 px`.

## Phase 3 live screenshots (Chromium, `docs/design/live/`)

### Today's Matches (`/`)

[320 × 700](live/home-320.png) · [390 × 844](live/home-390.png) · [430 × 932](live/home-430.png) · [768 × 1024](live/home-768.png) · [1366 × 768](live/home-1366.png) · [1440 × 900](live/home-1440.png) · [1920 × 1080](live/home-1920.png)

### Live Demo Match (`/matches/demo`)

[320 × 700](live/demo-320.png) · [390 × 844](live/demo-390.png) · [430 × 932](live/demo-430.png) · [768 × 1024](live/demo-768.png) · [1366 × 768](live/demo-1366.png) · [1440 × 900](live/demo-1440.png) · [1920 × 1080](live/demo-1920.png)

## Original Phase 1 preview screenshots (`docs/design/screens/`, dev `/preview` only)

[320 × 700](screens/320.png) · [390 × 844](screens/390.png) · [430 × 932](screens/430.png) · [768 × 1024](screens/768.png) · [1366 × 768](screens/1366.png) · [1440 × 900](screens/1440.png) · [1920 × 1080](screens/1920.png)
