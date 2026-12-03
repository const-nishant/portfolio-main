# design/shots — reference screenshots

Captured from the design artifact at 100% zoom on 2026-12-03, with the real fonts
(JetBrains Mono, IBM Plex Serif). Each image is the full board, stitched from slices.

| File | Board | Size |
|---|---|---|
| desktop-1280-dark.png  | Main.dc.html, theme dark   | 1280 × 7481 |
| desktop-1280-light.png | Main.dc.html, theme light  | 1280 × 7481 |
| phone-390-dark.png     | Mobile.dc.html, theme dark | 390 × 9974 |
| phone-390-light.png    | Mobile.dc.html, theme light| 390 × 9974 |
| design-system.png      | DesignSystem.dc.html       | 1280 × 1700 |
| terminal.png           | Terminal.dc.html (dark only) | 1280 × 900 |
| ssh.png                | SSH.dc.html (dark only)    | 1280 × 880 |

Known, expected differences from the built site:
- Sections use the mock's fixed 739px min-height (the site uses calc(100svh - header)).
- FILES copy still says data/projects/… and "go validator" (changed on purpose in Phase 1).
- Default state only: pipe = "nishant projects", whoami, --about, Offbeat Pravasi, projects command.
- Phone width is 390, not 375.
