# const-nishant.in — portfolio

## Source of truth
- Design: design/*.dc.html (copied byte for byte from the artifact). Match copy, colours, fonts (JetBrains Mono, IBM Plex Serif), spacing, themes and interactions exactly. Don't redesign. design/Mobile.dc.html is the same page as Main at phone width (<720px rules).
- Data: content/*.json only, validated by schemas/*.schema.json and tools/validate-content.mjs. Never invent projects, metrics, dates, links or copy. If something is missing, ask.
- Never put my phone number or date of birth anywhere.
- Derived data (stack counts, tech→project map, condensed experience) is computed in lib/, never hand-typed.

## Architecture
- One data layer feeds three interfaces: web, curl (plain text) and SSH (TUI). None of them keeps its own copy of the data.
- Web: static-first, dark/light theme, green accent, responsive exactly as Mobile.dc.html.
- curl: when the client is curl, serve the man-page text as in design/Terminal.dc.html, 78 columns. Routes: /, /projects, /projects/<slug>, /stack, /contact, and JSON with Accept: application/json.
- SSH: TUI matching design/SSH.dc.html. Later phase, read-only.

## Working rules
- Never add Co-Authored-By or any Claude/AI attribution to commits or PRs.
- Work one phase at a time and stop for review at the end of each.
- Small commits. npm run validate plus build and tests must pass before you say a phase is done.
- Compare the result against design/ at desktop width and 375px, in both themes, and list any differences.
- Accessibility: everything works by keyboard, focus is visible, reduced motion is respected, contrast is at least 4.5:1.
- Don't add dependencies without saying why.
