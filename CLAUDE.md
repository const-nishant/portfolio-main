# CLAUDE.md

Guidance for Claude Code when working in this repository.

## Project

Personal portfolio for **const-nishant**, presented as a desktop-inspired shell
(custom dock, menu bar, boot screen, draggable application windows).

- **Framework:** Next.js 16 (App Router) with `output: "export"` — static site, no server runtime.
- **Language:** TypeScript, React 19.
- **Styling:** Tailwind CSS v4 (via `@tailwindcss/postcss`), `clsx` + `tailwind-merge`, `class-variance-authority`.
- **UI primitives:** `radix-ui`, icons from `lucide-react`, animation via `framer-motion`.
- **Deploy:** GitHub Actions (`.github/workflows/static.yml`) builds and publishes to GitHub Pages on push to `master`. Custom domain via `CNAME`.

## Layout

- `app/` — `layout.tsx`, `page.tsx`, `globals.css`, and `portfolio-data.ts` (site content lives here).
- `components/` — desktop shell pieces (`desktop-shell.tsx`, `dock.tsx`, `menu-bar.tsx`, `app-window.tsx`, `boot-screen.tsx`, `custom-cursor.tsx`, `context-menu.tsx`, …) and `components/apps/` for individual window apps.
- `lib/` — shared helpers.
- `components.json` — shadcn-style component config.

## Commands

| Task | Command |
|------|---------|
| Install deps | `npm ci` |
| Dev server | `npm run dev` |
| Production build (static export to `out/`) | `npm run build` |

There is no test suite or linter configured. After non-trivial changes, run `npm run build` to confirm the static export still succeeds.

## Conventions

- Match the existing file style: functional components, `"use client"` only where interactivity requires it.
- Keep editable site content (projects, links, bio) in `app/portfolio-data.ts`, not hardcoded in components.
- Because the site is statically exported, do not add server actions, route handlers, or anything requiring a Node runtime at request time.
- Keep `optimizePackageImports` (`lucide-react`, `framer-motion`) in mind — prefer named imports.

## Claude Code setup

Project-scoped plugins/marketplaces are declared in `.claude/settings.json` (committed):

- `taste-skill` — design-taste guidance for layout, typography, motion, spacing.
- `ponytail` — pushes toward the simplest solution that works (YAGNI).
- `caveman` — terse "caveman-speak" output mode to cut token use.
- `playwright` (official) — browser automation / e2e testing.

Vendored skill in `.claude/skills/`:

- `web-design-guidelines` — Vercel's Web Interface Guidelines UI/UX/a11y audit (fetches the latest rules at run time).

---

## Design system kit (ux-ui-agent-skills)

The `ux-ui-agent-skills` kit is installed at the repo root. Its skills, rules,
commands, and helper scripts are the design authority for any UI work here.
`init` skipped this file, so the kit's operating rules are folded in below.

### When making a design decision, prioritise in this order

1. **User needs** — does this serve the user's goal, is the task completable?
2. **Accessibility** — perceivable, operable, understandable, robust (POUR).
3. **Consistency** — follows established patterns and tokens.
4. **Aesthetics** — visually balanced and intentional. `taste/` serves this tier only.
5. **Developer experience** — implementable, maintainable, composable.

Never trade a higher concern for a lower one. A brand colour that fails contrast
gets adjusted — taste never wins over POUR.

### Verification protocol — run gates, never claim

- Never state a contrast ratio, "WCAG pass", "100%", or "all states OK" you did
  not get from actually running a gate. If it wasn't run, say "not verified yet".
- Build against the rules, then gate; if a gate fails, fix and re-run until green.
- Render and LOOK — screenshot each state and click each control; gates don't
  prove pixels.
- One-command gate: `node scripts/accuracy_report.mjs` (or `/gate`). The
  render-based gates need headless Chrome — run `npm i -D playwright` once, or
  they print `SKIPPED` and exit 0, which reads like a pass.

### Non-negotiables

1. **Token by intent** — pick the token whose *meaning* matches the action.
   Destructive actions use the danger token everywhere (trigger and confirm
   dialog alike). A blue Delete is a bug.
2. **One theme, one source of truth** — everything renders from `tokens/*.json`
   via one CSS-variable layer. No per-page palette, no hardcoded hex/px/timing.
3. **Every interactive element ships eight states** — default, hover, focus,
   active, disabled, loading, error, selected.
4. **One thing leads** — every screen has a focal point; display type ≥ 2.5× body.
   A grid of identical tiles reads as generated.
5. **Zero emoji** in UI, code, JSON, copy, comments, or commit messages — use a
   lucide icon or plain words ("Warning:", "(pass)"). `python scripts/check_no_emoji.py` gates this.
6. **Output completeness** — deliver full files, never `// ... rest unchanged`.

### Request router — match the task, load the files, invoke the skill (`/name`)

| Request | Skill | Load |
|---------|-------|------|
| Tokens, palettes, theming | `design-tokens` | `tokens/*.json`; `scripts/validate_tokens.py` |
| Design/build a screen or component | `design-component` | `components/*.md`, `accessibility/aria-patterns.md`, `tokens/*` |
| Generate code in any framework | `design-code` | `frameworks/adapter-protocol.md`, `frameworks/` |
| Review / audit / score a design | `design-review` | `workflows/design-review.md`, `taste/design-taste.md` |
| Accessibility / WCAG / contrast | `a11y-audit` | `accessibility/*`; `scripts/contrast.py` |
| Apply a look / vibe / brand feel | `apply-aesthetic` | `taste/aesthetic-systems.md`, `design-systems/library/*` |
| Screenshot / mockup → matching code | `image-to-code` | `taste/*`; `scripts/measure_render.mjs`, `scripts/taste_audit.mjs` |
| Brand design system from scratch | `brandkit` | `taste/aesthetic-systems.md`; `scripts/validate_contrast.py` |
| Modernise an existing UI | `redesign` | `workflows/redesign-audit.md` |
| Map to/from another design system | `migrate-design-system` | `design-systems/interop-protocol.md`, `crosswalk.md` |
| Prototype / wireframe / user flow | `prototype` | `workflows/prototyping.md` |
| Write/review UI copy | `ux-writing` | `content/voice-tone.md` |
| Versioning / deprecation / add a component | `governance` | `workflows/governance.md` |
| Token build → CSS/Tailwind/iOS/Android | `token-build` | `workflows/token-build.md` |
| Figma ↔ code sync, Code Connect | `figma-integration` | `workflows/figma-integration.md` |
| QA gates / CI / visual regression | `design-qa` | `workflows/design-qa.md` |
| Performance / Core Web Vitals / jank | `performance` | `workflows/performance.md` |
| "Is this actually good" / taste verdict | `/critique` | `.claude/agents/design-critic.md`, `taste/*` |

Deeper rules load on demand from `.claude/rules/` — read the file when the task is
in that territory: `tokens-and-color.md`, `typography-and-spacing.md`,
`components.md`, `accessibility.md`, `frameworks.md`, `review-and-research.md`,
`brand-and-operations.md`.

Kit commands: `/gate` (one-command correctness), `/critique` (adversarial taste
review), `/ship`, `/scaffold-project`.

> Note: the kit's component *spec* docs (`components/atoms.md`, `molecules.md`, …)
> now live alongside this project's real React components in `components/`. The
> `.md` files are design references; the `.tsx`/`apps/`/`ui/` entries are the app.
