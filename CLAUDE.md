# CLAUDE.md — Naqsh

Guidance for Claude (and any contributor) working in this repository. Read this before every change. The phased roadmap and architecture decisions live in [`PLAN.md`](./PLAN.md).

## 1. What Naqsh is

Naqsh is a public historical data and research blog. Its defining traits:

- **Research integrity** — every article can carry inline citations, footnotes, a bibliography, and sources classified as *primary* or *secondary*. Documented facts are visually distinguishable from interpretation.
- **Historical connections** — typed, stored-once relationships between articles (predecessor, consequence, related person, contrasting account, …) with automatically derived backlinks.
- **Deep taxonomy** — unlimited-depth, self-referencing categories with breadcrumbs and collapsible trees.
- **One admin, many readers** — a single administrator manages everything through a dashboard; readers are anonymous and can only "like" posts.

Not in scope unless the owner approves: reader accounts, comments, newsletters, search services, analytics, i18n.

## 2. The $0 policy (non-negotiable)

- No paid APIs, subscriptions, paid fonts/icons/analytics, or services that **require a credit card** — even if the card would never be charged.
- Before adding any external service, verify its free tier in the official docs and record it in `PLAN.md` (ADR section).
- Every free-tier limit the project depends on must be listed in `PLAN.md` → "Free-tier limits we live within". If a feature would push us near a limit, stop and discuss.
- Never introduce a paid dependency or service without explicit written approval from the owner.

## 3. Technology stack (proposed — see ADR-001…004 in PLAN.md)

Versions verified with `npm view` on 2026-12-21. Pin exact versions when installing; re-verify at install time.

| Concern | Choice | Version |
|---|---|---|
| Framework | Astro (static output for public pages, on-demand routes only for `/admin` and `/api`) | astro 7.5.2 |
| Hosting adapter | `@astrojs/cloudflare` | 15.0.0 |
| Hosting | Cloudflare Workers with Static Assets (ADR-005) | — |
| Database | Cloudflare D1 (SQLite) | — |
| ORM / migrations | Drizzle ORM + drizzle-kit | 0.45.4 / 0.31.11 |
| Validation | Zod | 4.6.7 |
| CLI (D1 migrations, deploy) | Wrangler | 4.176.0 |
| Unit/integration tests | Vitest | 5.1.2 |
| E2E + accessibility | Playwright + @axe-core/playwright | 1.66.1 / 4.14.1 |
| Bot protection | Cloudflare Turnstile (free, no card) | — |
| Fonts | Self-hosted open-licence fonts (OFL), subset `woff2` | — |

Package manager: **npm** (Node 22 LTS). Do not add pnpm/yarn/bun lockfiles.

Open decisions (owner to confirm, see PLAN.md §"Decisions needed"): admin auth method, media storage, editor format.

## 4. Folder organization

```
/
├─ CLAUDE.md, PLAN.md, README.md, LICENSE
├─ astro.config.mjs        # framework config only — no site values here
├─ cloudflare.config.ts    # Worker name + bindings (D1, vars). No secrets. (The adapter ignores wrangler.toml.)
├─ drizzle.config.ts       # drizzle-kit: schema.ts → migrations/
├─ migrations/             # generated SQL migrations (committed; never hand-edited after apply)
├─ docs/                   # security.md (controls, reviews) · operations.md (backup, restore, incidents, usage)
├─ scripts/                # node-only tooling (d1-local.ts: local migrate/seed/reset; d1-backup.ts; admin-password.ts)
├─ public/                 # static files served as-is (`_headers`: security headers for static pages)
├─ src/
│  ├─ config/              # SINGLE SOURCE OF TRUTH for non-visual config
│  │  ├─ site.config.ts    # site name, tagline, copy, social links, default meta
│  │  ├─ routes.ts         # every URL/path builder in the app
│  │  ├─ navigation.ts     # nav items (labels reference routes.ts)
│  │  ├─ places.ts         # photographs of real places + credits (shown on /credits/)
│  │  └─ features.ts       # feature flags (created with the first real flag)
│  ├─ styles/
│  │  ├─ tokens.css        # SINGLE SOURCE OF TRUTH for visual values
│  │  └─ global.css        # resets + element defaults, consumes tokens only
│  ├─ db/
│  │  ├─ schema.ts         # all tables, enums, relations (Drizzle)
│  │  ├─ types.ts          # inferred row/insert types re-exported from schema
│  │  ├─ client.ts         # createDb(env.DB) → typed Drizzle client
│  │  ├─ backup.ts         # backup format: restore statements, tables left out (node-only)
│  │  ├─ seed.sql          # development seed (never production content)
│  │  └─ queries/          # public.ts (published-only reads) · admin/ (admin reads + mutations, one file per domain)
│  ├─ domain/              # pure logic, no I/O (slugify, tree building, relation normalization, citation numbering)
│  ├─ server/              # server-only code: auth, sessions, rate limit, validation schemas
│  ├─ components/
│  │  ├─ public/           # reader-facing components
│  │  ├─ admin/            # dashboard components
│  │  └─ shared/           # truly shared primitives
│  ├─ layouts/
│  ├─ dev/               # dev-only pages (style guide), injected only by `astro dev`
│  ├─ pages/
│  │  ├─ (public routes)   # prerendered
│  │  ├─ admin/            # on-demand, auth-guarded
│  │  └─ api/              # on-demand endpoints (likes, admin mutations)
│  └─ middleware.ts        # admin guard + security headers
└─ tests/
   ├─ unit/                # mirrors src/domain, src/server
   ├─ integration/         # queries against a local D1 (miniflare)
   └─ e2e/                 # Playwright + axe
```

Rules:
- `src/domain/` must stay pure (no DB, no fetch, no Astro imports) so it is trivially unit-testable.
- `src/server/` and `src/db/` must never be imported by client-side scripts. Admin code never ships to public pages.
- One module per concern. If a file passes ~300 lines, split by domain, not by "utils".
- No `utils.ts`/`helpers.ts` dumping grounds.

## 5. Single Source of Truth

| To change… | Edit only… |
|---|---|
| Database ids, Turnstile site key, Worker bindings | `cloudflare.config.ts` |
| Site photographs and their licence credits | `src/config/places.ts` (files in `src/assets/places/`) |
| Color, font, size, spacing, radius, shadow, z-index, breakpoint, motion duration/easing | `src/styles/tokens.css` |
| Site name, tagline, footer text, default SEO, social links | `src/config/site.config.ts` |
| Any URL or path | `src/config/routes.ts` |
| Nav labels and order | `src/config/navigation.ts` |
| Turn a feature on/off | `src/config/features.ts` |
| Table, column, enum (e.g. source kind, relation type seeds) | `src/db/schema.ts` (+ generated migration) |
| Input validation shape | the Zod schema next to the server handler, derived from `schema.ts` where possible |

Enforcement:
- Components use `var(--token)` — never raw hex, px spacing, ms durations, or font names. (A lint/grep check is added in Phase 2.)
- Links are built with `routes.ts` helpers — never string-concatenated paths.
- Per-post presentation overrides (accent color, layout, cover style) are **data** stored on the post and applied as CSS custom properties that override tokens; allowed values are an enum in `schema.ts`.
- Rooms: a band with its own solid colour sets `data-ground` (tokens.css), which re-points the text and accent tokens for everything inside. No gradients. The only width breakpoint is at the end of tokens.css and switches `--wide-*` tokens.
- Every photograph must be free-licensed (CC0, CC BY, CC BY-SA, public domain), self-hosted and credited in `places.ts`.
- Do not build a giant config object. Each file owns one domain; don't add indirection layers on top of them.

## 6. Coding conventions

- TypeScript `strict: true`. No `any` without a one-line reason comment.
- Prefer platform features (HTML, CSS, Web APIs, Astro built-ins) over libraries.
- Components: `.astro` by default. Interactive islands use vanilla TS or tiny scripts; a UI framework (e.g. Preact) only with a documented reason in PLAN.md.
- Names: `kebab-case` files, `PascalCase` components, `camelCase` functions, `snake_case` DB columns.
- Comments explain *why*, not *what*. Known shortcuts get `// shortcut: <limit>, <when to upgrade>`.
- Errors: never swallow. Expected failures throw `DomainError` (src/domain/errors.ts) with a code the admin UI can explain.

### Database rules
- Change `src/db/schema.ts`, then `npm run db:generate`; commit the schema and the generated migration together. CI fails on drift.
- Public pages read through `src/db/queries/public.ts` only; every query there must filter on published status, and every new query needs a probe in `tests/privacy/draft-isolation.test.ts`.
- Don't use `db.batch()` for selects with joins (drizzle-orm 0.45.4 mis-maps shared column names); run reads with `Promise.all`. Batching writes is fine.
- Read every generated migration before committing. If drizzle-kit rebuilds a table (`__new_<table>` + `DROP TABLE`), rewrite it: D1 keeps foreign keys on inside the migration, so dropping a parent table cascade-deletes child rows. Prefer `ALTER TABLE … ADD` (column-level `CHECK` is allowed) and add a test that applies the migration over existing rows (see `0003_post_lang` in `tests/integration/migrations.test.ts`).
- D1 allows at most 100 bound parameters per query; pass large id lists via a subquery or `json_each`, not `inArray`.

- Deploy only with `npm run deploy` / `npm run deploy:preview` (docs/operations.md → Deploy): plain `cf deploy` would publish local data. Apply remote migrations by hand first.

### Dependency rules
- Every new dependency needs: a reason it can't be done in <~30 lines, licence check (MIT/Apache/BSD/ISC/OFL), and size impact on public pages (should be 0 KB for server/admin-only deps).
- Verify the latest stable version via `npm view <pkg> version` before installing; pin exact versions.
- Remove dependencies that stop being used in the same commit.

## 7. Performance & accessibility standards

Performance budgets (public pages, mobile, Lighthouse):
- Performance ≥ 95, Accessibility = 100, Best Practices ≥ 95, SEO ≥ 95.
- JavaScript shipped on an article page: ≤ 15 KB gzipped total (like button + connection previews).
- LCP < 2.0 s, CLS < 0.05 on throttled 4G.
- Fonts: ≤ 3 families (Source Serif 4 for text, Marcellus for headings, Noto Naskh Arabic for Arabic), self-hosted subset `woff2` via Astro's Fonts API, `font-display: swap` with metric-matched fallbacks; no preload unless Lighthouse shows a need (it did for the upright Source Serif faces: CLS on systems without Georgia; Marcellus latin is preloaded for the same reason).
- Images: responsive `srcset`, modern formats, explicit width/height, lazy below the fold.

Accessibility (WCAG 2.2 AA):
- Semantic HTML first (`article`, `nav`, `aside`, `figure`, `cite`, `ol` for footnotes).
- Every interactive element is keyboard-reachable with a visible focus style from tokens.
- Footnote references and back-references are real links, announced correctly.
- Category trees use `details/summary` or a correct ARIA tree pattern.
- All motion is wrapped so `prefers-reduced-motion: reduce` disables non-essential animation (motion tokens collapse to 0).
- Color contrast ≥ 4.5:1 for text; accent overrides are validated against background before saving.

## 8. Security requirements

- **Public/admin separation**: public pages are prerendered from *published* rows only; drafts never reach the static build or any public endpoint.
- Every `/admin/*` page and every mutating `/api/*` endpoint checks the admin session **server-side** in middleware *and* in the handler (defence in depth): start each with `const denied = await requireAdmin(db, request); if (denied) return denied;`. The like endpoint is the one public exception.
- No public registration. Exactly one admin identity.
- Secrets (password hash/pepper, session signing key, Turnstile secret, any API token) live only in Cloudflare secrets / `.dev.vars` (git-ignored). Never in `cloudflare.config.ts`, client code, or commits.
- Sessions: random 256-bit IDs, stored hashed in D1, `HttpOnly; Secure; SameSite=Strict` cookies, absolute + idle expiry, rotation on login, server-side revocation on logout.
- CSRF: `SameSite=Strict` plus Origin check on every mutating request (`src/middleware.ts`).
- The admin password is generated (`npm run admin:password`), never chosen: its hash is fast because of the 10 ms CPU limit (ADR-002).
- Validate all input with Zod at the server boundary. Use parameterized queries only (Drizzle).
- Rich text/HTML from the editor is sanitized on save with an allowlist; YouTube embeds are rebuilt from a validated video ID (`youtube-nocookie.com`), never stored as raw iframe HTML.
- Security headers via middleware: strict CSP, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `frame-ancestors 'none'`.
- Likes: anonymous, deduplicated by a keyed daily hash (never raw IPs), Turnstile-verified, rate-limited.
- Document every security assumption in `PLAN.md` → "Security model".

## 9. Git conventions

- Conventional commits: `type(scope): summary` — types `feat`, `fix`, `docs`, `chore`, `refactor`, `test`, `perf`, `style`, `build`, `ci`.
- Atomic commits: one logical change each. Never mix unrelated features.
- Commit locally after each meaningful change (one area of a phase); push once per phase, after `npm run verify` passes.
- Before pushing: `git fetch` and confirm `origin/main` has not moved unexpectedly. Dashboard media uploads (`chore(media): add src/assets/media/…`, ADR-003) are expected commits: pull them, don't report them.
- **Never** force-push, rebase published history, `reset --hard` over user work, or amend pushed commits.
- If the working tree is dirty with unknown changes, the branch is unexpected, or the remote has unreviewed commits: **stop and report**.
- Never commit `.dev.vars`, `.env*`, `.wrangler/`, `.cloudflare/`, `.astro/`, `node_modules/`, `backups/` (contains drafts), or build output (`.cloudflare/output/`).

## 10. Testing & verification

Full strategy, CI rules and the category → phase roadmap: `PLAN.md` → "Testing strategy".

```
tests/
├─ helpers/        # shared test utilities (e.g. createTestD1 → fresh in-memory Miniflare D1)
├─ unit/           # pure logic and config contracts
├─ integration/    # real D1 (Miniflare/workerd), never a remote database
├─ privacy/        # secrets/local state never tracked; later: draft isolation
├─ build/          # checks on .cloudflare/output after `npm run build`
├─ smoke/          # read-only checks against the live site (after a deploy; no secrets)
├─ e2e/            # Playwright + axe against the production build (astro preview)
└─ visual/         # screenshot baselines (from Phase 5)
```

Commands: `npm run check` (types) · `npm test` (unit + db + privacy) · `npm run build:seed` (build from a fresh seeded throwaway D1 — what the build/e2e suites expect) · `npm run test:build` · `npm run test:e2e` (Chromium; needs `npx playwright install --no-shell chromium` once) · `npm run test:visual` / `npm run test:lighthouse` (nightly workflow; visual baselines are generated in CI) · `npm run verify` (everything, CI order).

- New logic ships with tests in the same commit. Each test file creates its own D1 via `createTestD1()`; no shared state.
- Tests must be able to fail: for security and privacy guards (auth, sessions, draft isolation, admin guard), break the code once locally and watch the test go red. Other tests don't need this step.
- CI (`.github/workflows/ci.yml`) must stay green on `main`. It uses no secrets; never add `pull_request_target`.
- Expensive suites (cross-browser, visual, Lighthouse) run nightly, on demand, or with PR label `full-tests`, never on push. A red nightly visual job after an intended UI change is expected until its baselines are regenerated (docs/operations.md → Routine).
- Development speed: while building a phase, run only the tests for the area you're changing (`npx vitest run <file>`, `npx playwright test <file>`). Run `npm run verify` once, at the end of the phase. Check by hand (curl, screenshots) only what no test covers, e.g. how a new page looks the first time.
- Never skip, at any speed: reading generated migrations, draft-isolation probes, secrets/privacy tests.
- A phase is "done" when `npm run verify` passes locally and CI is green after its single push. Report failures honestly with output.

## 11. Workflow rules for Claude

- **Start every session by reading `PLAN.md` → Progress.** The first unticked phase is the next one; its task checklist says what's left. Then read that phase's section and the related ADRs.
- Work one approved phase at a time. Do not start the next phase without explicit approval.
- Keep `PLAN.md` current: tick tasks (`- [x]`) in the commit that completes them, tick the phase and update the Progress list and Status line when it's done, and move anything deferred into the phase that now owns it.
- Read the relevant code and this file before changing anything; update this file when a convention changes.
- Smallest complete change: no speculative features, abstractions, or options nobody asked for.
- Never overwrite or discard existing user work. Ask before deleting files.
- When a free-tier fact matters, check the official docs instead of relying on memory, and record the date checked.
