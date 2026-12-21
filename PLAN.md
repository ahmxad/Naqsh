# PLAN.md — Naqsh Implementation Plan

Status: **Phase 1 in progress** (Phase 0 approved 2026-12-21).
Conventions and rules: see [`CLAUDE.md`](./CLAUDE.md).
Free-tier facts below were checked against official docs on **2026-12-21**. Re-check before relying on them.

---

## Architecture at a glance

```
              Readers (anonymous)                         Admin (one person)
                     │                                           │
        static HTML/CSS (CDN, unlimited)                  /admin/* (on-demand)
                     │                                           │
            ┌────────┴────────┐                         auth middleware
            │ CF Workers      │ ◄── build reads published ──┐    │
            │  static assets  │     rows from D1 at build   │    │
            └────────┬────────┘                             │    ▼
                     │ tiny islands                    ┌────┴──────────┐
                     ▼                                 │ Cloudflare D1 │
            /api/likes (Worker route) ───────────────► │   (SQLite)    │
              Turnstile + rate limit                   └───────────────┘
                                                              ▲
            "Publish" in admin ── Workers Builds deploy hook ── rebuild static site
```

Key idea: **public pages are prerendered static HTML** (served free and without request caps from the CDN). Only the like endpoint and the admin dashboard run as Functions, which keeps us far under the Workers free quota (100,000 requests/day) and D1 read quota. Publishing triggers a rebuild via a Pages deploy hook (500 builds/month on Free is ample for a one-person blog; changes are batched if needed).

---

## ADR-001 — Database: Cloudflare D1 vs Supabase

**Status:** Accepted · **Date:** 2026-12-21

### Context
Naqsh needs relational data (posts, nested categories, sources, citations, typed many-to-many connections, likes), one admin login, media storage, and must stay $0 with no credit card, hosted on Cloudflare (Workers, see ADR-005).

### Verified free-tier facts

**Cloudflare D1 (Workers Free)** — docs dateModified 2026-11-30 / 2026-10-30
- 5,000,000 rows read/day; 100,000 rows written/day; reset 00:00 UTC.
- 500 MB max per database; 5 GB total per account; 10 databases.
- 7-day Time Travel (point-in-time restore).
- On exceeding daily limits: queries error until reset (no surprise bill — there's nothing to bill).
- No card needed (part of the Workers Free plan).

**Supabase Free** — pricing page, 2026-12-21 (docs pages could not be fetched; items marked ⚠ unverified)
- 500 MB database per project; 2 active free projects.
- 1 GB file storage, 50 MB max upload; 5 GB egress.
- 50,000 auth MAU; 500,000 Edge Function invocations; unlimited API requests.
- **Projects pause after 1 week of inactivity.** ⚠ Restore process and long-pause data retention not verified.
- **No automatic backups on Free.**
- ⚠ Card requirement not stated on the pricing page.

### Comparison

| Criterion | Cloudflare D1 | Supabase |
|---|---|---|
| Long-term cost | $0; hard daily caps, errors instead of bills | $0; pauses when idle |
| Pause policy | None | Paused after 7 days without activity — fatal for a low-traffic archive unless kept alive artificially |
| DB size | 500 MB per DB (text-heavy blog ≈ tens of thousands of articles) | 500 MB |
| Backups | 7-day Time Travel included | None on Free |
| Auth | None built-in (we build a small admin-only auth) | Full auth (50k MAU) — mostly unused by a single admin |
| Relational modelling | SQLite: FKs, unique constraints, recursive CTEs (category trees), triggers | Postgres: richer types, RLS, `ltree` |
| Media storage | Separate (R2 / other — see ADR-003) | 1 GB included |
| Security | Binding only accessible server-side; no public endpoint, no keys to leak | Public anon key + RLS; service-role key must never leak; RLS mistakes expose drafts |
| Cloudflare integration | Native binding, same vendor, local dev via Wrangler | External HTTP; extra secrets; extra latency |
| Maintainability | One vendor, one dashboard, SQL migrations via drizzle-kit | Two vendors, two sets of credentials |
| Scalability (realistic) | Static pages absorb traffic; D1 only serves likes + admin | Fine, but unneeded |
| Main limitation | 100k writes/day, 500 MB/DB, no built-in auth or storage | 7-day pause, no backups, 2 projects |

### Decision (proposed)
**Use Cloudflare D1.** The inactivity pause and lack of backups make Supabase Free a poor fit for a research archive that may go weeks without edits. Supabase's main advantage (auth + storage) matters little for a single-admin site. D1 has no public attack surface, binds natively to Workers, and its limits are far above what a static-first blog consumes.

### Consequences
- We own a small, well-tested admin auth module (ADR-002).
- Media storage is decided separately (ADR-003).
- If the DB ever approaches 400 MB, revisit (archive likes, split DBs, or discuss a paid plan with the owner).

---

## ADR-002 — Admin authentication

**Status:** Accepted by default (option 1) — owner may still override before Phase 7

Finding: **Cloudflare Access (Zero Trust Free) requires entering payment details during onboarding**, even though it doesn't charge ("this step is still needed but you will not be charged" — Cloudflare One setup docs, 2026-10-12). That violates the no-card rule, so it's dropped from the plan.

Options:
1. **Recommended — built-in single-admin login**: password hashed with PBKDF2-SHA-256 (Web Crypto, high iteration count) stored as a Cloudflare secret; Turnstile on the login form; per-IP login rate limit and lockout in D1; server-side sessions in D1 (hashed random IDs, `HttpOnly; Secure; SameSite=Strict`, 12 h idle / 7 d absolute expiry, rotation on login). Zero dependencies, no external service.
2. **GitHub OAuth restricted to one GitHub user ID**: free, no card, no password to manage; adds an OAuth app and a dependency on GitHub availability.
3. Passkeys (WebAuthn): strongest, but more code to get right; can be added later on top of option 1.

### Security model (applies to any option)
- Middleware guards `/admin/*` and mutating `/api/*`; handlers re-check (defence in depth).
- CSRF: `SameSite=Strict` + `Origin` header check on all mutations.
- Logout deletes the session row; all sessions can be revoked from the dashboard.
- Secrets only in Cloudflare secrets / `.dev.vars`.
- Assumption: a single admin; no role system. Limitation: no 2FA in option 1 until passkeys are added.

---

## ADR-003 — Media storage

**Status:** Accepted by default (repo-based media) — owner may still override before Phase 6

- **R2** free tier: 10 GB-month storage, 1M Class A, 10M Class B ops/month, free egress. Enabling R2 goes through a "checkout flow"; Cloudflare's docs read for this ADR don't state whether a card is required, and in practice it commonly asks for a payment method. **Treat as "may require a card" until the owner checks their dashboard.**
- **Fallback (no card): media in the Git repository.** The admin "upload" commits the image to the repo via the GitHub API (fine-grained token scoped to this repo, stored as a secret); Astro optimizes it at build into responsive `srcset` images. Limits: 25 MiB per static asset, 20,000 assets per Worker version on Free (re-verify in Phase 6); GitHub recommends repos stay < 1 GB. Fine for an editorial blog with optimized images.
- YouTube: never stored — only validated video IDs, rendered with `youtube-nocookie.com` behind a click-to-load facade.
- D1 BLOBs rejected: would eat the 500 MB DB limit.

Recommendation: start with **repo-based media** (zero risk to the $0 rule); switch to R2 only if the owner confirms no card is required.

---

## ADR-004 — Rendering strategy & framework

**Status:** Accepted

- **Astro 7** with `@astrojs/cloudflare`: public routes `prerender = true`; `/admin/*` and `/api/*` rendered on demand.
- Build reads published content from D1 (via Wrangler's platform proxy / D1 HTTP API with a read-scoped token). Drafts are filtered in the query layer, so they cannot enter the build.
- Publish/unpublish/edit triggers a **Workers Builds deploy hook**. Budget: 3,000 build minutes/month; dashboard shows "pending changes, rebuild now" so edits can be batched.
- Like counts: baked into HTML at build; the like island fetches the live count lazily (one small request) and updates after a like.
- Why not full SSR: every page view would consume Workers requests (100k/day cap) and D1 reads, and add latency. Static is faster, cheaper, and safer.
- To verify in Phase 5: how the build-time prerender reaches the *remote* D1 (the adapter prerenders inside workerd with the Worker's bindings; it accepts a `remoteBindings` option).

---

## ADR-005 — Hosting: Cloudflare Workers instead of Pages

**Status:** Accepted (owner, 2026-12-21) · supersedes the "Cloudflare Pages" target

- `@astrojs/cloudflare` 15.0.0 (released 2026-12-11) deploys only to **Cloudflare Workers with Static Assets**. The last adapter supporting Pages is 12.6.13, which needs Astro 5.
- Same free plan, no card: "Requests to static assets are free and unlimited"; on-demand routes count toward 100,000 requests/day. Git deploys via Workers Builds (3,000 build minutes/month, 1 concurrent).
- The adapter reads only `cloudflare.config.ts` (new `cf/config` format) and ignores `wrangler.toml`.
- Adapter defaults we turn off: KV-backed Astro sessions (`session: false`; admin sessions live in D1, ADR-002) and the Cloudflare Images binding (images are optimized at build with `imageService: 'compile'`).

---

## Data model sketch (finalized in Phase 3)

- **posts**: id, slug (unique), title, subtitle, excerpt, body (format per editor decision), status (`draft|published`), published_at, updated_at, created_at, cover_media_id, presentation fields (`layout` enum, `accent` token-or-validated-hex, `cover_style` enum, `theme` enum).
- **categories**: id, parent_id → categories.id (nullable, restrict), slug, name, description, sort_order. Unique (parent_id, slug) plus a partial unique index on slug for top-level rows. Cycle prevention in the domain layer (SQLite triggers can't use recursive CTEs) plus a not-own-parent CHECK. Trees/breadcrumbs built in TypeScript from the flat list; subtree post listing via recursive CTE.
- **post_categories**: post_id, category_id (many-to-many; a post may sit in several branches).
- **sources**: id, kind (`primary|secondary`), title, author(s), publisher, date (free-text historical date + optional ISO), url, archive_url, accessed_at, notes. Reusable across posts.
- **notes** (citations + footnotes): id, post_id (cascade), key (used inline as `[^key]`, unique per post), source_id (nullable, restrict), locator, quote, text. CHECK: a source or text is required. Footnote numbers derived from first reference — never stored.
- **relation_types**: id, key, label, inverse_label, symmetric (bool). Seeded: related-event (sym), predecessor ↔ consequence, related-person (sym), related-civilization (sym), contrasting-account (sym). New types = new rows, no schema change.
- **relations**: id, from_post_id, to_post_id, type_id, note, created_at. Stored **once**; unique (from, to, type); symmetric types stored with normalized order (`from < to`); CHECK from ≠ to. Backlinks = reverse query using `inverse_label`.
- **media**: id, path/key, alt (required), caption, credit/licence, width, height.
- **likes**: post_id, voter_hash (SHA-256 of IP + UA + daily rotating salt), created_at. Unique (post_id, voter_hash). Counter cached on posts or via a count view.
- **sessions**, **login_attempts**: admin auth only.

---

## Free-tier limits we live within

- Workers/Functions: 100,000 requests/day, 10 ms CPU/request, 128 MB memory (2026-12-17).
- Workers Static Assets: "Requests to static assets are free and unlimited" (2026-11-12).
- Workers Builds: 3,000 build minutes/month, 1 concurrent, 20 min timeout; deploy hooks 10/min per Worker (2026-10-28).
- D1: 5M reads/day, 100k writes/day, 500 MB/DB, 5 GB total, 50 queries per invocation.
- Turnstile: free, unlimited challenges, 20 widgets.
- R2 (if approved): 10 GB-month, 1M Class A, 10M Class B/month.

---

## Testing strategy

### Layers and where they run

| Layer | Tool (all free, no card) | Location | Runs |
|---|---|---|---|
| Types | `astro check` (TypeScript) | — | every push/PR |
| Unit | Vitest | `tests/unit/` | every push/PR |
| D1 integration | Vitest + Miniflare (local in-memory D1 on real workerd) | `tests/integration/` | every push/PR |
| Privacy / hygiene | Vitest + git | `tests/privacy/` | every push/PR |
| Build output | Vitest over `.cloudflare/output/` | `tests/build/` | every push/PR |
| Dependency audit | `npm audit --omit=dev --audit-level=high` | CI step | every push/PR |
| E2E + accessibility | Playwright (Chromium) + @axe-core/playwright | `tests/e2e/` | every PR + main (from Phase 5) |
| Cross-browser / responsive | Playwright Firefox + WebKit + mobile viewports | `tests/e2e/` | nightly, main, PR label `full-tests` |
| Visual regression | Playwright `toHaveScreenshot` (baselines in repo, Linux only) | `tests/visual/` | nightly, main, PR label `full-tests` |
| Performance | Lighthouse CI (`@lhci/cli`, local filesystem reports) + JS-size budget test | `tests/build/`, `lighthouserc` | nightly, main, label `full-tests`; JS budget every push |
| Static security analysis | GitHub CodeQL + dependency review (free for public repos) | workflow | PR + weekly |
| External links | link checker over built HTML | workflow | weekly |
| Deployment smoke | Playwright against the live URL, no secrets | workflow | after each production deploy |

Commands (local = CI):

- `npm run check` — type check
- `npm test` — unit + D1 integration + privacy (`test:unit`, `test:db`, `test:privacy` run one layer)
- `npm run build && npm run test:build` — build, then check the artifact
- `npm run verify` — everything above, in CI order

### CI security rules

- Workflows trigger on `push` (main) and `pull_request` only. **Never `pull_request_target`**, so fork PRs run with a read-only token and no secrets.
- Test workflows need **no secrets**: the database is a fresh in-memory Miniflare D1 per test file. Production credentials only ever live in the (Phase 9) deploy workflow, behind a protected GitHub Environment that runs on `main` only.
- `permissions: contents: read` by default; checkout with `persist-credentials: false`.
- Third-party actions are pinned to full commit SHAs (tag in a comment); Dependabot proposes weekly updates as reviewable PRs.
- Failing types, tests, build, build-output checks, budgets or high/critical audit findings fail the job.

### Branch protection (GitHub repo settings → Rules → Rulesets, free for public repos)

Recommended ruleset on `main`, to be applied by the owner (or by Claude with explicit approval):

1. Block force pushes and deletion (matches CLAUDE.md §9). **Applied 2026-12-21** as ruleset `protect-main` (id 30123348) on the default branch.
2. Require status check **`verify`** (job in `CI`) to pass. Note: required checks also block direct pushes, so either move to short PR-based changes, or add the owner as a bypass actor and rely on CI on every push. Decide before enabling.
3. Later (Phase 5+): also require the E2E job.

### Testing roadmap — categories by phase

| Category | Introduced | What it proves |
|---|---|---|
| Unit | **1** (config contract) → 3, 4 | Pure domain logic: slugs, category tree, cycle checks, footnote numbering, relation normalization |
| Integration | **1** (D1 capabilities) → 3, 4, 7 | Real D1 behaviour: FKs, recursive CTEs, unique/check constraints, atomic batches; then query modules |
| Database migration & integrity | **3** (journal ↔ files, FKs, constraints, seed loads, drift check in CI) | Fresh DB = all migrations applied in order; schema has no drift from `schema.ts`; FK/unique/check constraints present; seed loads |
| Content integrity | **3** (refs ↔ notes, bibliography split, restrict/cascade rules) → 5 | Every citation points at a source; footnote refs ↔ notes ↔ back-links match; bibliography split primary/secondary; relations have both ends and valid types |
| Unicode / RTL / Markdown | **1** (D1 round-trip) → 3, 5 | Arabic/diacritics/combining marks survive DB, slugs and Markdown; `dir`/`lang` set correctly; bidi-safe rendering |
| Privacy | **1** (repo hygiene, build leaks), **3** (canary draft vs every public query) → 5, 7 | Secrets never tracked or bundled; a canary draft never appears in any query, HTML, sitemap, RSS or API response |
| Performance & build | **1** (build checks, JS budget) → 2, 5, 8 | Build succeeds; JS/CSS/font budgets; Lighthouse thresholds (CLAUDE.md §7) |
| SEO & metadata | **1** (basics) → 5 | title, description, canonical, OG, `lang`; valid sitemap, robots, RSS; one `h1` |
| Accessibility (WCAG 2.2 AA) | **2** (token contrast, axe light/dark, skip link, focus, reflow, reduced motion) → 5, 6 | axe zero violations per template; keyboard paths; focus visible; reduced-motion honoured |
| Internal link integrity | 5 | Every internal `href`/`src` in the build resolves; footnote anchors exist; no orphaned category pages |
| E2E | 5 → 6, 7 | Reader journeys; admin create → publish → visible |
| Responsive / cross-browser | 5 | Chromium, Firefox, WebKit; phone/tablet/desktop viewports |
| Visual regression | 5 | Screenshot baselines of key templates, incl. RTL and per-post presentation overrides |
| Security | **1** (audit gate) → 7, 8 | Authz matrix (every admin route rejects anonymous), session expiry/forgery, CSRF origin check, CSP/headers, input validation, sanitizer, CodeQL |
| Rate limiting / abuse | 7 | Duplicate likes ignored; per-IP limit; Turnstile failure rejected; login lockout |
| Backup & recovery | 8 | Export local D1 → restore into a fresh DB → row counts and checksums match |
| Deployment smoke | 9 | Live site: home, an article, sitemap, like endpoint reachable; `/admin` requires login; no draft canary |

---

## Phases

Each phase ends with: all checks green, acceptance criteria met, commits pushed, and a stop for owner review.

### Phase 1 — Environment Setup & Final Architecture
- **Status:** done 2026-12-21, including the testing architecture and CI (see Testing strategy). Notes: build output is `.cloudflare/output/` (not `dist/`); local D1 state is `.cloudflare/state/`, so Phase 3 must point Wrangler's local migrations at the same state; `npm audit` shows 5 moderate advisories in Astro's build-time `svgo`/`css-what` chain with no non-breaking fix yet — recheck in Phase 8.
- **Objectives:** working skeleton with the decided stack; no features.
- **Tasks:** confirm ADR decisions; re-verify versions; minimal Astro project, add adapter, Wrangler, TypeScript strict, Vitest; `cloudflare.config.ts` with D1 binding; `.gitignore` (`.dev.vars`, `.wrangler`, `dist`); `npm run check` script; local D1 database (remote one created in Phase 9, needs the owner's `wrangler login`); README dev instructions.
- **Deliverables:** `npm run dev` serves a placeholder page locally on the Cloudflare runtime; `npm run check` passes.
- **Depends on:** Phase 0 approval + answers to decisions.
- **Acceptance:** fresh clone → `npm ci && npm run verify` succeeds; CI green on GitHub; no secrets in repo.
- **Commits:** `chore(init): scaffold astro project with cloudflare adapter`, `chore(tooling): add typescript strict, vitest and check script`, `chore(db): configure d1 binding`, `docs(readme): add local development guide`.

### Phase 2 — Design Tokens & Foundation
- **Status:** done 2026-12-21. Notes: no breakpoint tokens (CSS variables can't be used in `@media`; layouts are intrinsic); `features.ts` deferred until the first real flag exists; fonts are Source Serif 4 (Latin, upright + italic) and Noto Naskh Arabic (Arabic only, via `unicode-range`), self-hosted from pinned npm packages with no preload; Lighthouse moves to Phase 5 (axe + keyboard + reflow tests cover the shell now); the magic-value check is a unit test (`tests/unit/no-magic-values.test.ts`), not a separate lint tool.
- **Objectives:** the visual system and config sources of truth.
- **Tasks:** `tokens.css` (color, type scale, spacing, radius, shadow, motion, breakpoints, z-index; reduced-motion overrides); `global.css`; self-hosted OFL fonts (subset); `site.config.ts`, `routes.ts`, `navigation.ts`, `features.ts`; base layout (skip link, header, footer, landmarks); a check script that fails on raw hex/px/ms outside `tokens.css`.
- **Deliverables:** styled empty shell; style guide page (dev-only) showing tokens.
- **Depends on:** Phase 1.
- **Acceptance:** changing one token/config value changes it everywhere; magic-value check passes; axe clean; Lighthouse a11y 100 on shell.
- **Commits:** `feat(tokens): establish centralized design tokens`, `feat(config): add site, routes, navigation and feature config`, `feat(layout): add accessible base layout`, `build(lint): forbid magic values outside tokens`.

### Phase 3 — Data Layer, Citations & Nested Taxonomy
- **Status:** done 2026-12-21. Notes: citations and footnotes are one `notes` table (a note cites a source and/or carries commentary), referenced in Markdown as `[^key]` with numbers derived from first reference; fact-vs-interpretation marking lives in the Markdown and is rendered in Phase 5; the bibliography is derived from cited sources (no separate uncited list yet); presentation fields and media move to Phase 6 with the editor that uses them; migrations are generated by drizzle-kit and applied by `cf d1 migrations apply` (local and remote share the same bookkeeping); `cf d1 query` has no local mode, so the dev seed is loaded through Miniflare into the same `.cloudflare/state`; the DB binding has a placeholder local `id` until the real database is created in Phase 9; drizzle-orm 0.45.4's D1 `batch()` mis-maps joined selects with shared column names, so reads run in parallel instead (writes may still batch).
- **Objectives:** schema, migrations, and query modules for posts, categories, sources, citations, media.
- **Tasks:** `schema.ts` + migrations; seed script with realistic sample history content; domain logic: slugify, category tree builder, breadcrumb path, cycle detection, citation/footnote numbering, fact vs interpretation; query modules (published-only public queries separated from admin queries).
- **Deliverables:** migrated local D1 with seed data; tested query layer.
- **Depends on:** Phase 1 (Phase 2 not required).
- **Acceptance:** unit tests for all domain logic; integration tests prove: unlimited nesting works, cycles rejected, deleting a category doesn't orphan posts silently, public queries never return drafts.
- **Commits:** `feat(schema): implement historical content schema`, `feat(taxonomy): add self-referencing category tree`, `feat(citations): add sources, citations and footnote numbering`, `test(db): cover taxonomy and draft isolation`.

### Phase 4 — Historical Connections Engine
- **Objectives:** typed, stored-once, bidirectional relationships.
- **Tasks:** `relation_types` seed; normalization for symmetric types; connect/disconnect/change-type queries; backlink derivation; grouped "connections" view model per post (outgoing + incoming with correct labels).
- **Deliverables:** `src/domain/connections.ts` + `src/db/queries/connections.ts`.
- **Depends on:** Phase 3.
- **Acceptance:** tests: A→B predecessor shows on B as consequence; symmetric A–B stored once regardless of direction; duplicates rejected; self-links rejected; deleting a post removes its relations; adding a relation type needs no migration.
- **Commits:** `feat(connections): add relation types and normalized storage`, `feat(connections): derive backlinks with inverse labels`, `test(connections): cover symmetry, duplicates and cascades`.

### Phase 5 — Public Blog UI & Accessibility
- **Objectives:** the reader experience, fully static.
- **Tasks:** home, article page (editorial layout, inline citations, footnotes with back-links, bibliography split primary/secondary, published/updated dates, fact/interpretation styling), connections panel with keyboard-accessible hover/focus previews, category index + collapsible tree + breadcrumbs + filtering, per-post presentation overrides, YouTube facade, responsive images, RSS, sitemap, OG meta, 404; subtle micro-interactions honoring reduced motion.
- **Deliverables:** complete public site prerendered from seed data.
- **Depends on:** Phases 2–4.
- **Acceptance:** axe zero violations on every template; full keyboard walkthrough; Lighthouse budgets in CLAUDE.md §7 met; JS ≤ 15 KB gz per article; works with JS disabled (except likes/previews).
- **Commits:** `feat(article): add editorial article layout`, `feat(citations): render footnotes and bibliography`, `feat(connections): add connections panel and previews`, `feat(taxonomy): add category browsing and breadcrumbs`, `feat(seo): add rss, sitemap and meta`, `perf(media): add responsive images and youtube facade`.

### Phase 6 — Admin Dashboard
- **Objectives:** effortless content management (behind a temporary dev-only guard until Phase 7).
- **Tasks:** post list/filters; editor (format per decision) with slug management, draft/publish, dates, cover, presentation controls with live preview + contrast check; source library + citation picker + footnote management; media upload (per ADR-003) with required alt text; connections UI (search post, pick type, connect/disconnect, view backlinks); category tree manager (create/rename/move/reorder/delete with safety prompts); "rebuild site" button + pending-changes indicator.
- **Deliverables:** `/admin` fully functional against local D1.
- **Depends on:** Phases 3–5.
- **Acceptance:** E2E: create draft → add citations, category, connection → publish → appears on rebuilt public site; drafts never appear; admin UI keyboard accessible; all inputs Zod-validated server-side.
- **Commits:** one per area, e.g. `feat(admin): add post editor`, `feat(admin): add source and citation manager`, `feat(admin): add connections manager`, `feat(admin): add category tree manager`, `feat(admin): add presentation controls`, `feat(admin): add media manager`, `feat(admin): trigger rebuild on publish`.

### Phase 7 — Admin Authentication & Anonymous Likes
- **Objectives:** lock down admin; ship likes.
- **Tasks:** implement ADR-002 option chosen; sessions, login rate limit, logout, revoke-all; middleware guard + per-handler checks; CSRF origin checks; security headers/CSP; likes endpoint with Turnstile, salted voter hash, unique constraint, per-IP rate limit; like island (progressive enhancement, aria-pressed, live region).
- **Deliverables:** secured admin; working likes.
- **Depends on:** Phase 6.
- **Acceptance:** tests: every admin route/endpoint returns 401/redirect without session; expired/forged sessions rejected; brute-force lockout works; duplicate like ignored; rate limit enforced; no raw IPs stored; secrets absent from bundles (grep of `dist/`).
- **Commits:** `feat(auth): add admin login and sessions`, `feat(auth): guard admin routes in middleware`, `feat(security): add csp and security headers`, `feat(likes): add anonymous like endpoint with turnstile`, `feat(likes): add accessible like button`.

### Phase 8 — Testing, Security & Optimization
- **Objectives:** harden before launch.
- **Tasks:** full E2E suite + axe; security review (authz matrix, input validation, CSP, sanitizer, dependency audit); performance pass (fonts, images, critical CSS, JS budget); D1 query/index review; free-tier usage estimate; backup/export script (D1 export to SQL committed or downloaded); document security assumptions & limitations.
- **Deliverables:** `npm run verify` and all CI workflows green; `docs/security.md`; `docs/operations.md`.
- **Depends on:** Phases 1–7.
- **Acceptance:** all budgets met; zero axe violations; `npm audit` no high/critical; restore-from-export tested.
- **Commits:** `test(e2e): add reader and admin journeys`, `fix(security): …` (as needed), `perf(...)`, `docs(security): document security model`, `chore(ops): add d1 export script`.

### Phase 9 — Deployment to Cloudflare Workers
- **Objectives:** live site at `*.workers.dev` (custom domain optional, only if free/owned).
- **Tasks:** connect GitHub repo via Workers Builds; create remote D1 database; set secrets; apply remote migrations; create deploy hook; set production/preview environments (preview uses separate D1 DB); smoke test; enable Time Travel awareness in ops doc.
- **Deliverables:** production deployment; runbook.
- **Depends on:** Phase 8.
- **Acceptance:** production passes smoke E2E; admin login works only for owner; no card added anywhere; usage dashboards checked after 48 h.
- **Commits:** `ci(deploy): configure workers builds`, `chore(db): apply production migrations`, `docs(ops): add deployment runbook`.

---

## Defaults adopted (owner may override)

The owner approved starting Phase 1 without choosing, so the recommended options are in effect:

1. **Admin login** — built-in password + Turnstile + D1 sessions (alternative: GitHub OAuth locked to the owner's account). Cloudflare Access was dropped: it requires payment details at signup. Needed by Phase 7.
2. **Media storage** — images committed to the repo via the dashboard (alternative: R2, only if it can be enabled without a card). Needed by Phase 6.
3. **Article body format** — Markdown with citation shortcodes (alternative: WYSIWYG rich text). Needed by Phase 3.
