# Match centre

Lead with the chase and the number of legal balls remaining. Give the batting side the dominant numeral weight. The stadium background is an original generated illustration. Keep the score, flags and situation as separate UI elements. The local SVG mark uses a moving ball and stitched seam. Country flags come from flag-icons. The interface uses no team logos.

## Tokens

The theme and responsive custom properties live in [style.css](../../apps/web/src/style.css).

| Token                | Value and use                                                                                                                                                     |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ink, surface, raised | #090D0B canvas, #101612 shared sections, #171E19 table details                                                                                                    |
| paper, muted         | #F4F6F2 primary, #A2AEA6 secondary                                                                                                                                |
| accent               | #C5F467 chase, navigation and strike                                                                                                                              |
| wicket, four, six    | #FF6565, #67D5FF, #D4FF72 with text labels                                                                                                                        |
| type                 | Locally bundled Geist with tabular figures. Barlow Condensed 700 for 38–84 px scores and 26 px prediction choices. Labels 11–14 px, body 14 px, headings 18–24 px |
| space and radius     | Tailwind 4 px scale, adaptive 10–24 px gutters, 8 px controls and 13 px panels                                                                                    |
| elevation            | Thin line separators for tables and commentary. Floating shadow reserved for dialogs and controls                                                                 |

At 320 px use short labels and keep the current players and over in one surface. From 600 px show a full match selector, horizontal metrics and wider tables. At 930 px use an asymmetric two-column layout with a 1140 px maximum. The sticky score strip keeps navigation accessible. Prediction and scorecard tabs give direct access on small screens.

## Motion

Rolling digits use 250 ms, deliveries 200 ms and strike, feed and navigation changes 220 ms. The default CSS transition is 200 ms. A 1.15 second non-interactive graphic covers only the delivery row for FOUR, SIX or WICKET. An over ends with its six legal slots, extras and total, then a fresh timeline on the next delivery. The progress bar follows elapsed wall time. Connection icons distinguish four simulated conditions. Reduced motion disables rolling and celebrations. Historical replay does not trigger celebrations. Headers, labelled controls and Radix focus management support keyboard use.

## Reviewed Chromium screenshots

[320 × 700](screens/320.png) · [390 × 844](screens/390.png) · [430 × 932](screens/430.png) · [768 × 1024](screens/768.png) · [1366 × 768](screens/1366.png) · [1440 × 900](screens/1440.png) · [1920 × 1080](screens/1920.png)

The first review led to a revised stadium crop, minimum digit widths, a narrow-screen selector and automatic dismissal of manual controls on mobile delivery selection. For future changes, compare these captures against test-results/screens and check touch targets, long names, extras, focus and reduced motion.
